/**
 * Account API of #109 part 1 (decisions 5, 6; UX v2 §4.3 «Видалення акаунта»; spec §16а):
 * - `POST /api/account/delete` — a guest is deleted at once (it has nothing to come back to); an account needs a
 *   session under 10 minutes old (else 403 `reauth`), gets `deletionAt` = now + 7 days and loses every session.
 * - `POST /api/account/delete/cancel` — clears `deletionAt` within the 7 days (after a new sign-in).
 * - `PUT /api/profile/time-zone` `{ timeZone }` — once per 30 days (429 `retryAfterMs`), effective from the next local
 *   Monday 00:00 of the current zone.
 * While `deletionAt` is set every other API and the room refuse the user (403 `deleting`, `isDeleting`).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { readBody, send } from '../profile.ts';
import { deleteUsersIn } from './delete.ts';
import { isDeleting } from './deleting.ts';
import {
  DEFAULT_TIME_ZONE,
  effectiveTimeZone,
  nextLocalMonday,
  TIME_ZONE_CHANGE_EVERY_MS,
  validTimeZone,
} from './time-zone.ts';

export const ACCOUNT_DELETE_PATH = '/api/account/delete';
export const ACCOUNT_DELETE_CANCEL_PATH = '/api/account/delete/cancel';
export const PROFILE_TIME_ZONE_PATH = '/api/profile/time-zone';

/** The undo window of an account deletion. */
export const DELETION_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
/** An account confirms the deletion with a session this fresh (a new sign-in or re-auth). */
export const FRESH_SESSION_MS = 10 * 60_000;

type Session = NonNullable<Awaited<ReturnType<GameAuth['api']['getSession']>>>;

async function sessionOf(auth: GameAuth, req: IncomingMessage): Promise<Session | null> {
  const headers = new Headers();
  if (req.headers.authorization !== undefined)
    headers.set('authorization', req.headers.authorization);
  return auth.api.getSession({ headers });
}

function failed(res: ServerResponse, what: string, e: unknown): void {
  console.error(`${what} request failed`, (e as Error).message);
  if (!res.headersSent) send(res, 500);
  else res.end();
}

export async function handleAccountDelete(
  auth: GameAuth,
  db: Db | null,
  holdsSeat: (userId: string) => boolean,
  req: IncomingMessage,
  res: ServerResponse,
  now: () => Date = () => new Date(),
  /** Network audit r7 M2 (spec §25 З393): a seat on the other slot during a rollout counts the same. */
  seatElsewhere: ((authorization: string) => Promise<boolean>) | null = null,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const session = await sessionOf(auth, req);
    if (session === null) return send(res, 401);
    const user = session.user;
    if (isDeleting(user)) return send(res, 403, { error: 'deleting' });
    // A seat in a waiting room or a running match would outlive the user: leave the room first (UX shows why).
    if (holdsSeat(user.id)) return send(res, 409, { error: 'inMatch' });
    const authorization = req.headers.authorization;
    if (
      seatElsewhere !== null &&
      authorization !== undefined &&
      (await seatElsewhere(authorization))
    )
      return send(res, 409, { error: 'inMatch' });
    const ctx = await auth.$context;
    if (user.isAnonymous === true) {
      if (db === null) {
        await ctx.internalAdapter.deleteUserSessions(user.id);
        await ctx.internalAdapter.deleteUser(user.id);
      } else {
        await db.transaction((tx) => deleteUsersIn(tx, [user.id]));
      }
      return send(res, 200, { deleted: 'now' });
    }
    const t = now();
    if (t.getTime() - new Date(session.session.createdAt).getTime() > FRESH_SESSION_MS) {
      return send(res, 403, { error: 'reauth' });
    }
    const deletionAt = new Date(t.getTime() + DELETION_GRACE_MS);
    await ctx.internalAdapter.updateUser(user.id, { deletionAt });
    await ctx.internalAdapter.deleteUserSessions(user.id);
    return send(res, 200, { deleted: 'scheduled', deletionAt: deletionAt.toISOString() });
  } catch (e) {
    failed(res, 'account delete', e);
  }
}

export async function handleAccountDeleteCancel(
  auth: GameAuth,
  req: IncomingMessage,
  res: ServerResponse,
  now: () => Date = () => new Date(),
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const session = await sessionOf(auth, req);
    if (session === null) return send(res, 401);
    const at = (session.user as { deletionAt?: Date | string | null }).deletionAt ?? null;
    // Only within the 7 days: once the time has passed the daily run deletes the account whatever happens.
    if (at !== null && new Date(at).getTime() > now().getTime()) {
      const ctx = await auth.$context;
      await ctx.internalAdapter.updateUser(session.user.id, { deletionAt: null });
    }
    return send(res, 200, { deleted: null });
  } catch (e) {
    failed(res, 'account delete cancel', e);
  }
}

const TimeZoneBody = z.strictObject({ timeZone: z.string().max(64) });

export async function handleTimeZone(
  auth: GameAuth,
  req: IncomingMessage,
  res: ServerResponse,
  now: () => Date = () => new Date(),
): Promise<void> {
  try {
    if (req.method !== 'PUT') return send(res, 405);
    const session = await sessionOf(auth, req);
    if (session === null) return send(res, 401);
    const user = session.user;
    if (isDeleting(user)) return send(res, 403, { error: 'deleting' });
    const raw = await readBody(req, 1024);
    if (raw === null) return send(res, 413);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return send(res, 400, { error: 'invalid' });
    }
    const body = TimeZoneBody.safeParse(json);
    const zone = body.success ? validTimeZone(body.data.timeZone) : null;
    if (zone === null) return send(res, 400, { error: 'invalid' });
    const t = now();
    const current = effectiveTimeZone(
      {
        timeZone: user.timeZone ?? DEFAULT_TIME_ZONE,
        timeZoneNext: user.timeZoneNext ?? null,
        timeZoneNextAt: user.timeZoneNextAt ?? null,
      },
      t,
    );
    const ctx = await auth.$context;
    if (zone === current) {
      // Asking for the zone that counts drops a pending change; it is not a change of its own.
      if ((user.timeZoneNext ?? null) !== null) {
        await ctx.internalAdapter.updateUser(user.id, {
          timeZone: current,
          timeZoneNext: null,
          timeZoneNextAt: null,
        });
      }
      return send(res, 200, { timeZone: current, next: null, from: null });
    }
    const last = user.timeZoneChangedAt ?? null;
    if (last !== null) {
      const wait = new Date(last).getTime() + TIME_ZONE_CHANGE_EVERY_MS - t.getTime();
      if (wait > 0) return send(res, 429, { retryAfterMs: wait });
    }
    const from = nextLocalMonday(t, current);
    await ctx.internalAdapter.updateUser(user.id, {
      timeZone: current,
      timeZoneNext: zone,
      timeZoneNextAt: from,
      timeZoneChangedAt: t,
    });
    return send(res, 200, { timeZone: current, next: zone, from: from.toISOString() });
  } catch (e) {
    failed(res, 'time zone', e);
  }
}
