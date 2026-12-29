/**
 * Player profile API (#97): the bot level of the player's solo matches. `GET /api/profile/bot-level` answers
 * `{ level, lock, effective }`; `PUT` with `{ lock: 'easy' | 'intermediate' | 'medium' | 'expert' | null }` locks the level in
 * Settings or returns it to «авто за результатом» (UX v2 §4.4). The bearer session token of #69 identifies the
 * player. The ladder keeps moving `level` while a lock holds, so unlocking returns to the earned level.
 */
import type { PeerReturn } from './deploy/forward.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { deleteEventsOf } from './analytics/analytics.ts';
import { isDeleting } from './accounts/deleting.ts';
import { minorPolicy } from './accounts/minor.ts';
import { moderationNotices, nickReplacement } from './friends/moderation.ts';
import type { Db } from './db/client.ts';
import { BOT_LEVELS, effectiveBotLevel, type BotLevel } from '@rollisle/bots';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { users } from './db/schema.ts';
import { isSuspended, minorUntilOf, type GameAuth } from './auth/auth.ts';
import { FORWARDED_HEADER } from './deploy/routing.ts';

export const PROFILE_BOT_LEVEL_PATH = '/api/profile/bot-level';
/** A body above this is not a bot-level request. */
const MAX_BODY_BYTES = 256;

const Level = z.enum(BOT_LEVELS as [BotLevel, ...BotLevel[]]);
export const BotLevelBody = z.object({ lock: Level.nullable() }).strict();

export interface BotLevelView {
  readonly level: BotLevel;
  readonly lock: BotLevel | null;
  readonly effective: BotLevel;
}

/** Stored values are checked by the DB; anything else reads as the start of the ladder. */
export function botLevelView(user: Readonly<Record<string, unknown>>): BotLevelView {
  const level = Level.safeParse(user['botLevel']).data ?? 'easy';
  const lock = Level.safeParse(user['botLevelLock']).data ?? null;
  return { level, lock, effective: effectiveBotLevel(level, lock) };
}

/**
 * The answer on the wire. A client from before the expert level (spec §25 З900) reads three levels only and hides the
 * setting on any other, so it gets `medium` in the known fields; the real values go beside them in `full`.
 */
export function botLevelAnswer(v: BotLevelView): BotLevelView & { readonly full?: BotLevelView } {
  if (v.level !== 'expert' && v.lock !== 'expert') return v;
  const known = (l: BotLevel): BotLevel => (l === 'expert' ? 'medium' : l);
  return {
    level: known(v.level),
    lock: v.lock === null ? null : known(v.lock),
    effective: known(v.effective),
    full: v,
  };
}

export function send(res: ServerResponse, status: number, body?: unknown): void {
  if (body === undefined) {
    res.writeHead(status);
    res.end();
    return;
  }
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

export async function readBody(
  req: IncomingMessage,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<string | null> {
  const raw = await readRawBody(req, maxBytes);
  return raw === null ? null : raw.toString('utf8');
}

/** The body's exact bytes (a webhook signature covers them, #237); null when above `maxBytes`. */
export function readRawBody(
  req: IncomingMessage,
  maxBytes: number = MAX_BODY_BYTES,
): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    // An oversized body is read to its end and dropped, so the answer still reaches the client; a flood is cut.
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size <= maxBytes) chunks.push(c);
      else if (size > 64 * maxBytes) req.destroy();
    });
    req.on('end', () => resolve(size > maxBytes ? null : Buffer.concat(chunks)));
    req.on('error', reject);
    // A cut flood ends with 'close' only.
    req.on('close', () => resolve(null));
  });
}

/** Handles one request to PROFILE_BOT_LEVEL_PATH. Never throws: errors become 4xx/5xx answers. */
export async function handleBotLevel(
  auth: GameAuth,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'GET' && req.method !== 'PUT') return send(res, 405);
    const headers = new Headers();
    const authorization = req.headers.authorization;
    if (authorization !== undefined) headers.set('authorization', authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    if (isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    if (req.method === 'GET') return send(res, 200, botLevelAnswer(botLevelView(session.user)));
    const raw = await readBody(req);
    if (raw === null) return send(res, 413);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return send(res, 400);
    }
    const body = BotLevelBody.safeParse(json);
    if (!body.success) return send(res, 400);
    const ctx = await auth.$context;
    const user = await ctx.internalAdapter.updateUser(session.user.id, {
      botLevelLock: body.data.lock,
    });
    return send(res, 200, botLevelAnswer(botLevelView(user)));
  } catch (e) {
    console.error('profile request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}

/** Spec 121 decision 1: the player's policy flags; never an age or a date. */
export const ME_PATH = '/api/me';

/**
 * Handles `GET /api/me` → `{ policy }` (MinorPolicy), plus `nickReplacedAt` (ISO) and `nickReplacedRule` while moderation replaced the
 * player's nick in the last 30 days (safety audit r1 M4, D335), so the profile can say why, and `suspension` and
 * `reportOutcome` (D769, D770) for the hub. Never throws.
 */
export async function handleMe(
  auth: GameAuth,
  req: IncomingMessage,
  res: ServerResponse,
  db: Db | null = null,
): Promise<void> {
  try {
    if (req.method !== 'GET') return send(res, 405);
    const headers = new Headers();
    const authorization = req.headers.authorization;
    if (authorization !== undefined) headers.set('authorization', authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    const now = new Date();
    const [replaced, notices] =
      db === null
        ? [null, {}]
        : await Promise.all([
            nickReplacement(db, session.user.id, now),
            moderationNotices(db, session.user.id, now),
          ]);
    return send(res, 200, {
      policy: minorPolicy(session.user, now),
      ...(replaced === null
        ? {}
        : { nickReplacedAt: replaced.at.toISOString(), nickReplacedRule: replaced.rule }),
      ...notices,
    });
  } catch (e) {
    console.error('me request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}

/**
 * Scenario audit r5 group 5 M-2 (З370, D630): the age step answered 13–17 for a guest who came back by the browser's
 * cookie. The answer is taken (a guest only: an account answers 403 `account`, D631): `POST /api/me/minor` with `{ minorUntil: 'YYYY-MM-01' }` keeps the later of the stored
 * and the given month, and hides the online status (D191). It never makes a player older, so a stored 13–17 record
 * stays whatever the device answers. Answers `{ policy }`.
 */
export const ME_MINOR_PATH = '/api/me/minor';

export const MinorBody = z.object({ minorUntil: z.string() }).strict();

/** Handles one request to ME_MINOR_PATH. Never throws: errors become 4xx/5xx answers. */
export async function handleMeMinor(
  auth: GameAuth,
  req: IncomingMessage,
  res: ServerResponse,
  db: Db | null = null,
  /** З930: the player is 13–17 from now on. */
  changed: (userId: string) => void = () => undefined,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const headers = new Headers();
    const authorization = req.headers.authorization;
    if (authorization !== undefined) headers.set('authorization', authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    if (isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    // D631: an account with a login is never changed by an answer on a shared device; the client starts a guest.
    if (session.user['isAnonymous'] !== true) return send(res, 403, { error: 'account' });
    const raw = await readBody(req);
    if (raw === null) return send(res, 413);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return send(res, 400);
    }
    const body = MinorBody.safeParse(json);
    if (!body.success) return send(res, 400);
    const now = new Date();
    const given = minorUntilOf(body.data, now);
    if (!(given instanceof Date)) return send(res, 400);
    const stored = session.user.minorUntil == null ? null : new Date(session.user.minorUntil);
    if (stored !== null && stored.getTime() >= given.getTime()) {
      return send(res, 200, { policy: minorPolicy(session.user, now) });
    }
    if (db !== null) {
      const month = given.toISOString().slice(0, 10);
      // greatest() skips a null. One statement, so two answers at once still keep the later month (as merge.ts does).
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            minorUntil: sql`greatest(${users.minorUntil}, ${month}::date)`,
            showOnline: false,
          })
          .where(eq(users.id, session.user.id));
        // З825: nothing is collected from 13–17, so what came before the answer goes too.
        await deleteEventsOf(tx, [session.user.id]);
      });
    } else {
      const ctx = await auth.$context;
      await ctx.internalAdapter.updateUser(session.user.id, {
        minorUntil: given,
        showOnline: false,
      });
    }
    changed(session.user.id);
    return send(res, 200, { policy: minorPolicy({ minorUntil: given }, now) });
  } catch (e) {
    console.error('me minor request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}

/** Network audit r1 H3: the match in play that holds this session's seat, so a new tab or device can come back. */
export const ME_MATCH_PATH = '/api/me/match';

/**
 * Handles `GET /api/me/match` → `{ matchId: string | null, waiting?: true }` (null = nothing to come back to; `waiting`
 * for a waiting room before its start, network audit r2 N10); 401 without a session. `returnMatchOf` answers from the
 * rooms of this process; `elsewhere` (network audit r2 N1) asks the other server container that still holds matches
 * during a deploy, unless the request came from it; `orphans` (spec §25 З407) claims the matches of this session
 * that nobody holds. Never throws.
 */
export async function handleMyMatch(
  auth: GameAuth,
  returnMatchOf: (userId: string, suspended: boolean) => string | null,
  req: IncomingMessage,
  res: ServerResponse,
  elsewhere:
    ((userId: string, authorization: string) => Promise<string | PeerReturn | null>) | null = null,
  isWaitingRoom: (matchId: string) => boolean = () => false,
  orphans: ((userId: string) => Promise<boolean>) | null = null,
  /** Scenario audit r7 group 3 L-2 (spec §25 З446): the room code a match of this process started from. */
  startedCodeOf: ((matchId: string) => string | null) | null = null,
  held: ((userId: string) => Promise<boolean>) | null = null,
): Promise<void> {
  try {
    if (req.method !== 'GET') return send(res, 405);
    // `?code=` of a friend's link: the answer says when it leads into this very match (`sameRoom`).
    const askedCode =
      new URL(req.url ?? '/', 'http://x').searchParams.get('code')?.trim().toUpperCase() ?? null;
    const headers = new Headers();
    const authorization = req.headers.authorization;
    if (authorization !== undefined) headers.set('authorization', authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    const userId = session.user.id;
    const suspended = isSuspended(session.user, new Date());
    const forwarded = req.headers[FORWARDED_HEADER] !== undefined;
    /** The other container's match or waiting room; null without one (or for a forwarded request). */
    const peerOf = async (): Promise<string | PeerReturn | null> =>
      elsewhere !== null && authorization !== undefined && !forwarded
        ? elsewhere(userId, authorization)
        : null;
    let matchId = returnMatchOf(userId, suspended);
    let peer = matchId === null ? await peerOf() : null;
    // Scenario audit r7 group 3 (spec §25 З407): a match nobody holds is claimed here, then looked for again (here,
    // or on the machine that claimed it first). Never for a request a peer forwarded: that one answers for its rooms.
    if (
      matchId === null &&
      peer === null &&
      orphans !== null &&
      !forwarded &&
      (await orphans(userId))
    ) {
      matchId = returnMatchOf(userId, suspended);
      if (matchId === null) peer = await peerOf();
    }
    // Network audit r3 M1: the other container's waiting room is told as one (the hub's «Твоя кімната ще чекає»).
    if (peer !== null && typeof peer !== 'string')
      return send(
        res,
        200,
        peer.waiting ? { matchId: peer.matchId, waiting: true } : { matchId: peer.matchId },
      );
    if (matchId === null) matchId = peer;
    // Backlog D09 (spec §25 З457): no room answers, but a live match another machine owns still holds the seat (its slot
    // is down and may come back, or its lease runs out and a machine claims it): the hub asks again a while. Additive:
    // older clients read only `matchId`. Never for a forwarded request (the asking machine says it).
    if (matchId === null && held !== null && !forwarded && (await held(userId).catch(() => false)))
      return send(res, 200, { matchId: null, pending: true });
    // Older clients read only `matchId`; a match in play keeps the old answer. A room of the other container is a
    // match unless the peer says it is a waiting room (network audit r3 M1, above).
    if (matchId !== null && isWaitingRoom(matchId))
      return send(res, 200, { matchId, waiting: true });
    const sameRoom =
      matchId !== null &&
      askedCode !== null &&
      askedCode !== '' &&
      startedCodeOf !== null &&
      startedCodeOf(matchId) === askedCode;
    return send(res, 200, sameRoom ? { matchId, sameRoom: true } : { matchId });
  } catch (e) {
    console.error('my match request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}

/** Network audit r7 M2 (spec §25 З393): whether this session holds a seat in a room of this process. */
export const ME_SEAT_PATH = '/api/me/seat';

/**
 * Handles `GET /api/me/seat` → `{ holds: boolean }` from the rooms of this process only; 401 without a session. The
 * other slot asks it before a deletion or a merging sign-in during a rollout. Never throws.
 */
export async function handleMySeat(
  auth: GameAuth,
  holdsSeat: (userId: string) => boolean,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'GET') return send(res, 405);
    const headers = new Headers();
    if (req.headers.authorization !== undefined)
      headers.set('authorization', req.headers.authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    return send(res, 200, { holds: holdsSeat(session.user.id) });
  } catch (e) {
    console.error('my seat request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}

/** #118 decision 5: the account's app language for server texts (push, email, OG preview). */
export const PROFILE_LOCALE_PATH = '/api/profile/locale';
export const LOCALES = ['uk', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
const LocaleBody = z.strictObject({ locale: z.enum(LOCALES) });

/** The account's language, or null when the client never set it (server texts then use Ukrainian, D129). */
export function localeOf(user: Readonly<Record<string, unknown>>): Locale | null {
  const v = user['locale'];
  return v === 'uk' || v === 'en' ? v : null;
}

/**
 * `GET /api/profile/locale` → `{ locale: 'uk' | 'en' | null }`; `PUT { locale }` → the same. The client sets it at
 * sign-in and on a change in Settings → Мова. Never throws.
 */
export async function handleLocale(
  auth: GameAuth,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'GET' && req.method !== 'PUT') return send(res, 405);
    const headers = new Headers();
    const authorization = req.headers.authorization;
    if (authorization !== undefined) headers.set('authorization', authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    if (isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    if (req.method === 'GET') return send(res, 200, { locale: localeOf(session.user) });
    const raw = await readBody(req, MAX_BODY_BYTES);
    if (raw === null) return send(res, 413);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return send(res, 400);
    }
    const body = LocaleBody.safeParse(json);
    if (!body.success) return send(res, 400);
    const ctx = await auth.$context;
    const user = await ctx.internalAdapter.updateUser(session.user.id, {
      locale: body.data.locale,
    });
    return send(res, 200, { locale: localeOf(user) });
  } catch (e) {
    console.error('locale request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
