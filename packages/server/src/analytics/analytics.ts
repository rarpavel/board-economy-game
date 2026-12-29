/**
 * #100 decisions 1–3: product events in our own Postgres, only for users who agreed. `user_pid` is an HMAC of the
 * user id, so the events cannot be joined back to `users`, and `account_week` comes from the account's time zone.
 */
import { createHmac } from 'node:crypto';
import { and, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import {
  MAX_EVENT_AGE_MS,
  type ClientEvent,
  type CounterName,
  type EventName,
  type EventProps,
  type Platform,
} from '@rollisle/protocol';
import { isMinor } from '../accounts/minor.ts';
import type { Db } from '../db/client.ts';
import { analyticsCounters, analyticsEvents, users } from '../db/schema.ts';
import { dayKey, weekKey } from '../meta/time.ts';

/** HMAC-SHA256(user id, key), hex: the same user always maps to the same pid; without the key it cannot be reversed. */
export function userPid(userId: string, key: string): string {
  return createHmac('sha256', key).update(userId).digest('hex');
}

/** The pid key of this process (a secret, 32+ characters); null = analytics are off here. */
export function pidKeyFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env['ANALYTICS_PID_KEY'] ?? '';
  return key.length >= 32 ? key : null;
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** The invite events of other players that name one of these pids as the inviter. */
const invitedBy = (pids: readonly string[]) =>
  and(
    eq(analyticsEvents.name, 'invite_first_roll'),
    inArray(sql<string>`${analyticsEvents.props}->>'inviter_pid'`, [...pids]),
  );

/**
 * D766, З825: the events of these players go, and their pid leaves the events of the players they invited: on deletion,
 * and as soon as a player turns statistics off or is known to be 13–17. Without the key there is nothing to find them by.
 */
export async function deleteEventsOf(
  tx: Tx,
  userIds: readonly string[],
  key: string | null = pidKeyFromEnv(),
): Promise<void> {
  if (key === null || userIds.length === 0) return;
  const pids = userIds.map((id) => userPid(id, key));
  // One order for everybody: two players who invited each other can be erased at the same moment without a deadlock.
  await tx
    .select({ id: analyticsEvents.id })
    .from(analyticsEvents)
    .where(or(inArray(analyticsEvents.userPid, pids), invitedBy(pids)))
    .orderBy(analyticsEvents.id)
    .for('update');
  await tx.delete(analyticsEvents).where(inArray(analyticsEvents.userPid, pids));
  await tx
    .update(analyticsEvents)
    .set({ props: sql`${analyticsEvents.props} - 'inviter_pid'` })
    .where(invitedBy(pids));
}

/**
 * D766: a guest's events follow the guest into the account, so they also go when that account is deleted. An account
 * with statistics off (or of 13–17) takes none: the guest's events are erased (З824).
 */
export async function moveEvents(
  tx: Tx,
  fromId: string,
  toId: string,
  key: string | null = pidKeyFromEnv(),
  now: Date = new Date(),
): Promise<void> {
  if (key === null) return;
  const from = userPid(fromId, key);
  const to = userPid(toId, key);
  if (!(await consentOf(tx, toId, now))) return deleteEventsOf(tx, [fromId], key);
  // З825: what a guest with statistics off still had does not wake up under the account's consent.
  if (await consentOf(tx, fromId, now))
    await tx.update(analyticsEvents).set({ userPid: to }).where(eq(analyticsEvents.userPid, from));
  else await tx.delete(analyticsEvents).where(eq(analyticsEvents.userPid, from));
  // The invitees per host metric joins on it (metrics.ts).
  await tx
    .update(analyticsEvents)
    .set({
      props: sql`jsonb_set(${analyticsEvents.props}, '{inviter_pid}', to_jsonb(${to}::text))`,
    })
    .where(invitedBy([from]));
}

/** Where server-side code reports product events (game_start, game_end, rematch, invites, hints…). */
export interface Analytics {
  /** Writes `name` for the user if the user agreed; never throws (analytics must not break the game). */
  track<N extends EventName>(
    userId: string,
    name: N,
    props: EventProps<N>,
    at?: Date,
  ): Promise<void>;
  /** The user's pseudonymous id (for `inviter_pid`). */
  pid(userId: string): string;
}

/** No key or no database: nothing is collected. */
export const NO_ANALYTICS: Analytics = {
  track: () => Promise.resolve(),
  pid: () => '',
};

/**
 * D765: a consent counts only when it was given as an adult. Under 18 none is asked or taken (the age of digital
 * consent is up to 16 in the EU), and one given before 18 does not wake up on the birthday.
 */
function consentHolds(
  u: { readonly consent: Date | null; readonly minorUntil: Date | null },
  now: Date,
): boolean {
  if (u.consent === null) return false;
  return u.minorUntil === null || (!isMinor(u, now) && u.consent >= u.minorUntil);
}

/**
 * Consent and time zone of a user; null when the user did not agree, is 13–17 or does not exist. The row stays locked
 * until the events are written, so a withdrawal at the same moment waits and then erases them too (З823).
 */
async function consenting(tx: Tx, userId: string, now: Date): Promise<{ timeZone: string } | null> {
  const [u] = await tx
    .select({
      consent: users.analyticsConsentAt,
      minorUntil: users.minorUntil,
      timeZone: users.timeZone,
    })
    .from(users)
    .where(eq(users.id, userId))
    .for('share');
  return u === undefined || !consentHolds(u, now) ? null : { timeZone: u.timeZone };
}

export class PgAnalytics implements Analytics {
  private readonly db: Db;
  private readonly key: string;
  private readonly now: () => Date;

  constructor(db: Db, key: string, now: () => Date = () => new Date()) {
    this.db = db;
    this.key = key;
    this.now = now;
  }

  pid(userId: string): string {
    return userPid(userId, this.key);
  }

  async track<N extends EventName>(
    userId: string,
    name: N,
    props: EventProps<N>,
    at: Date = this.now(),
  ): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        const u = await consenting(tx, userId, this.now());
        if (u === null) return;
        await tx.insert(analyticsEvents).values({
          ts: at,
          name,
          userPid: this.pid(userId),
          accountWeek: weekKey(at, u.timeZone),
          props,
        });
      });
    } catch (e) {
      console.error('analytics event failed', name, (e as Error).message);
    }
  }

  /**
   * A client batch of a user who agreed; false when the user has no consent (nothing written). Buffered events keep
   * their own time; a time in the future is clamped to now, one older than the 24 h buffer is dropped.
   */
  async ingest(userId: string, events: readonly ClientEvent[]): Promise<boolean> {
    const now = this.now();
    const pid = this.pid(userId);
    return this.db.transaction(async (tx) => {
      const u = await consenting(tx, userId, now);
      if (u === null) return false;
      // Older than the device buffer can hold: dropped, so a backdated event cannot skew D1/D7.
      const fresh = events.filter((e) => e.ts >= now.getTime() - MAX_EVENT_AGE_MS);
      if (fresh.length === 0) return true;
      await tx.insert(analyticsEvents).values(
        fresh.map((e) => {
          const ts = new Date(Math.min(e.ts, now.getTime()));
          return {
            ts,
            name: e.name,
            userPid: pid,
            sessionId: e.session_id,
            platform: e.platform,
            appVersion: e.app_version,
            locale: e.locale,
            accountWeek: weekKey(ts, u.timeZone),
            props: e.props,
          };
        }),
      );
      return true;
    });
  }

  /** З823: consent off erases this player's events in the same step; those of other players and the counters stay. */
  async withdraw(userId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ analyticsConsentAt: null }).where(eq(users.id, userId));
      await deleteEventsOf(tx, [userId], this.key);
    });
  }
}

/** +1 on today's (UTC) anonymous counter. */
export async function countOne(
  db: Db,
  name: CounterName,
  platform: Platform,
  now: Date,
): Promise<void> {
  await db
    .insert(analyticsCounters)
    .values({ day: dayKey(now, 'UTC'), name, platform, n: 1 })
    .onConflictDoUpdate({
      target: [analyticsCounters.day, analyticsCounters.name, analyticsCounters.platform],
      set: { n: sql`${analyticsCounters.n} + 1` },
    });
}

/** Consent on or off (decision 4): off stops new events at once; `PgAnalytics.withdraw` also erases the old ones. */
export async function setConsent(db: Db, userId: string, consent: boolean, now: Date) {
  await db
    .update(users)
    .set({ analyticsConsentAt: consent ? now : null })
    .where(eq(users.id, userId));
}

export async function consentOf(db: Db | Tx, userId: string, now: Date): Promise<boolean> {
  const [u] = await db
    .select({ consent: users.analyticsConsentAt, minorUntil: users.minorUntil })
    .from(users)
    .where(eq(users.id, userId));
  return u !== undefined && consentHolds(u, now);
}

/**
 * З825: the rule «statistics off or 13–17 = no old events», for whatever way the player got there. Never reads the pid
 * back: it computes the pids of the players without a valid consent and looks for those among the events.
 */
async function* leftBehind(db: Db, now: Date, key: string): AsyncGenerator<string> {
  const rows = await db.execute<{ pid: string }>(sql`
    select user_pid as pid from ${analyticsEvents}
    union
    select ${analyticsEvents.props}->>'inviter_pid' from ${analyticsEvents}
      where ${analyticsEvents.name} = 'invite_first_roll' and ${analyticsEvents.props} ? 'inviter_pid'`);
  const known = new Set(rows.rows.map((r) => r.pid));
  if (known.size === 0) return;
  for (let after = ''; ;) {
    const page = await db
      .select({
        id: users.id,
        consent: users.analyticsConsentAt,
        minorUntil: users.minorUntil,
      })
      .from(users)
      .where(
        and(gt(users.id, after), or(isNull(users.analyticsConsentAt), isNotNull(users.minorUntil))),
      )
      .orderBy(users.id)
      .limit(5000);
    for (const u of page) if (!consentHolds(u, now) && known.has(userPid(u.id, key))) yield u.id;
    const last = page.at(-1);
    if (last === undefined) return;
    after = last.id;
  }
}

/** How many players the daily check would clear (dry run). */
export async function countLeftBehind(
  db: Db,
  now: Date,
  key: string | null = pidKeyFromEnv(),
): Promise<number> {
  if (key === null) return 0;
  const ids: string[] = [];
  for await (const id of leftBehind(db, now, key)) ids.push(id);
  return ids.length;
}

/** Clears at most `limit` such players; returns how many. A player who agrees at the same moment keeps the new events. */
export async function clearLeftBehind(
  db: Db,
  now: Date,
  limit: number,
  key: string | null = pidKeyFromEnv(),
): Promise<number> {
  if (key === null) return 0;
  const ids: string[] = [];
  for await (const id of leftBehind(db, now, key)) if (ids.push(id) >= limit) break;
  for (const id of ids)
    await db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, id)).for('update');
      // The time now, not of the batch: a consent given on the 18th birthday while it runs counts.
      if (!(await consentOf(tx, id, new Date()))) await deleteEventsOf(tx, [id], key);
    });
  return ids.length;
}
