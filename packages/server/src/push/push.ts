/**
 * #120: sending a push to a user (decisions 2, 4, 5). The switch of the kind must be on and the user must have a
 * subscription; the one-a-day limit and quiet hours decide in `policy.ts`. The day's push is claimed in a
 * transaction (the prefs row locked) before sending, so two pushes at once never both go; when no browser takes it,
 * the claim is taken back. 404/410 deletes the subscription, so do 5 failures in a row.
 */
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { pushLog, pushPrefs, pushSubscriptions, users, type PushKind } from '../db/schema.ts';
import { effectiveTimeZone } from '../accounts/time-zone.ts';
import { dayKey } from '../meta/time.ts';
import { decidePush, URGENT_KINDS, type PushDecision } from './policy.ts';
import type { PushTransport } from './transport.ts';

export const MAX_FAILURES = 5;

/** What the service worker gets: no text (the client words it, texts-v1), a nick at most, and where a tap goes. */
export interface PushPayload {
  readonly kind: PushKind;
  /** The friend's nick for `friendInvite` and `rematch` (null for a 13–17 friend, D191); null for `weekly`. */
  readonly nick: string | null;
  /** A path of the web app (`/r/{code}`, …). */
  readonly url: string;
}

export type PushOutcome =
  /** Sent to at least one browser of the user. */
  | { readonly kind: 'sent'; readonly browsers: number }
  /** The switch is off or the user has no subscription. */
  | { readonly kind: 'none' }
  | Exclude<PushDecision, { readonly kind: 'send' }>
  /** Every browser failed; the day's push stays unused. */
  | { readonly kind: 'failed' };

const PREF_OF: Record<PushKind, 'friends' | 'weekly'> = {
  friendInvite: 'friends',
  rematch: 'friends',
  weekly: 'weekly',
};

/** A fire-and-forget push for request handlers and rooms: errors are only logged. */
export function pushSender(
  db: Db,
  transport: PushTransport,
): (userId: string, payload: PushPayload) => void {
  return (userId, payload) => {
    sendPush(db, transport, userId, payload, new Date()).catch((e: unknown) =>
      console.error('push failed', (e as Error).message),
    );
  };
}

export async function sendPush(
  db: Db,
  transport: PushTransport,
  userId: string,
  payload: PushPayload,
  now: Date,
): Promise<PushOutcome> {
  const subs = await db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  if (subs.length === 0) return { kind: 'none' };

  const claim = await db.transaction(async (tx) => {
    // The prefs row is the per-user lock of the day's push (created with its defaults if missing).
    await tx.insert(pushPrefs).values({ userId }).onConflictDoNothing();
    const [prefs] = await tx
      .select()
      .from(pushPrefs)
      .where(eq(pushPrefs.userId, userId))
      .for('update');
    if (prefs === undefined || !prefs[PREF_OF[payload.kind]]) return { kind: 'none' } as const;
    const [u] = await tx
      .select({
        timeZone: users.timeZone,
        timeZoneNext: users.timeZoneNext,
        timeZoneNextAt: users.timeZoneNextAt,
      })
      .from(users)
      .where(eq(users.id, userId));
    if (u === undefined) return { kind: 'none' } as const;
    const zone = effectiveTimeZone(u, now);
    const today = dayKey(now, zone);
    // A local day is at most 26 h long (DST); older rows cannot be today's.
    const recent = await tx
      .select({ sentAt: pushLog.sentAt })
      .from(pushLog)
      .where(
        and(
          eq(pushLog.userId, userId),
          gt(pushLog.sentAt, new Date(now.getTime() - 26 * 60 * 60 * 1000)),
        ),
      );
    const sentToday = recent.some((r) => dayKey(r.sentAt, zone) === today);
    const decision = decidePush(payload.kind, now, zone, sentToday);
    if (decision.kind !== 'send') return decision;
    const [row] = await tx
      .insert(pushLog)
      .values({ userId, kind: payload.kind, sentAt: now })
      .returning({ id: pushLog.id });
    return { kind: 'claimed', logId: row?.id ?? null } as const;
  });
  if (claim.kind !== 'claimed') return claim;

  const body = JSON.stringify(payload);
  const urgent = URGENT_KINDS.has(payload.kind);
  const results = await Promise.all(
    subs.map(async (s) => ({ id: s.id, result: await transport.send(s, body, urgent) })),
  );
  let ok = 0;
  for (const { id, result } of results) {
    if (result === 'ok') {
      ok++;
      await db
        .update(pushSubscriptions)
        .set({ lastOkAt: now, failures: 0 })
        .where(eq(pushSubscriptions.id, id));
    } else if (result === 'gone') {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
    } else {
      const [row] = await db
        .update(pushSubscriptions)
        .set({ failures: sql`${pushSubscriptions.failures} + 1` })
        .where(eq(pushSubscriptions.id, id))
        .returning({ failures: pushSubscriptions.failures });
      if (row !== undefined && row.failures >= MAX_FAILURES)
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
    }
  }
  if (ok > 0) return { kind: 'sent', browsers: ok };
  // An urgent push that came while this one was being sent was dropped as `daily`; it is not sent again.
  if (claim.logId !== null) await db.delete(pushLog).where(eq(pushLog.id, claim.logId));
  return { kind: 'failed' };
}
