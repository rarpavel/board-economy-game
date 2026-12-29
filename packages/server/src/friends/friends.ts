/**
 * Friends (#110, spec §12 «Друзі», D183, §16а): mutual friendship by request and confirmation, a personal code, block
 * and report, status for friends. Every function takes the database and the time, so tests run a fake clock. Blocks
 * are checked in both directions and a refusal because of a block looks the same as «no such code», so nobody learns
 * who blocked them.
 */
import { randomInt } from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@rollisle/protocol';
import type { Tx } from '../accounts/delete.ts';
import type { Db } from '../db/client.ts';
import { onFriendsChanged } from '../meta/achievements-store.ts';
import { aliasLocale, minorAlias } from '../accounts/minor-alias.ts';
import { isMinor } from '../accounts/minor.ts';
import {
  blocks,
  friendRequests,
  friendships,
  invites,
  matchSeats,
  matches,
  reports,
  users,
} from '../db/schema.ts';
import { seatRef } from './seat-ref.ts';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
/** D183: an open request lives 14 days; after a decline the same person waits 14 days. */
export const REQUEST_TTL_MS = 14 * DAY;
export const DECLINE_COOLDOWN_MS = 14 * DAY;
/** D183: outgoing requests in a rolling day. */
export const REQUESTS_PER_DAY = 20;
/** Spec 110 decision 3: an after-game request within 7 days of the match end. */
export const AFTER_GAME_MS = 7 * DAY;
/**
 * Decision 6: «у мережі» = activity in the last 2 minutes, or a seat in a live room of this server. `last_seen_at`
 * is written at most once a minute (not every 5: a 5-minute step would show an active player offline 3 of 5 minutes).
 */
export const ONLINE_MS = 2 * MIN;
export const TOUCH_EVERY_MS = MIN;
/** Decision 8: recent players come from this many last finished matches. */
export const RECENT_MATCHES = 10;
/**
 * Safety audit r1 C2 (D310): open incoming requests a player can hold; past it new requests are refused. Counted
 * apart for guests and for accounts (D354).
 */
export const MAX_OPEN_INCOMING = 10;
/** D310: a guest younger than this sends at most `FRESH_GUEST_REQUESTS` code or link requests a day. */
export const FRESH_GUEST_MS = DAY;
export const FRESH_GUEST_REQUESTS = 3;

/** D310: who may send this player a friend request. */
export type RequestsFrom = 'all' | 'played' | 'off';
export const REQUESTS_FROM: readonly RequestsFrom[] = ['all', 'played', 'off'];

/** The stored choice, or the default: only people met in a match for 13–17 (D191), anyone with the code otherwise. */
export function requestsFromOf(
  u: {
    friendRequestsFrom?: string | null | undefined;
    minorUntil?: Date | string | null | undefined;
  },
  now: Date,
): RequestsFrom {
  const stored = u.friendRequestsFrom;
  if (stored === 'all' || stored === 'played' || stored === 'off') return stored;
  return isMinor(u, now) ? 'played' : 'all';
}

export type RequestSource = 'after_game' | 'code' | 'link';
export type RequestInput =
  | { readonly source: 'after_game'; readonly toUserId: string; readonly matchId: string }
  | { readonly source: 'code' | 'link'; readonly code: string };

/** `closed`: the player takes no requests from this sender now (D310: their choice, or too many open ones). */
export type RequestRefusal =
  'ownCode' | 'notFound' | 'alreadyFriends' | 'requestOpen' | 'notShared' | 'limit' | 'closed';
export type RequestResult =
  { readonly ok: 'sent' | 'accepted' } | { readonly refused: RequestRefusal };

const pair = (a: string, b: string): { userLo: string; userHi: string } =>
  a < b ? { userLo: a, userHi: b } : { userLo: b, userHi: a };

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function drawCode(): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++)
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  return code;
}

/** The user's friend code and tag, drawn on first use (crypto; a taken code is drawn again). */
export async function codeOf(db: Db, userId: string): Promise<{ code: string; tag: number }> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const [u] = await db
      .select({ code: users.friendCode, tag: users.tag })
      .from(users)
      .where(eq(users.id, userId));
    if (u === undefined) throw new Error('no such user');
    if (u.code !== null && u.tag !== null) return { code: u.code, tag: u.tag };
    try {
      await db
        .update(users)
        .set({ friendCode: u.code ?? drawCode(), tag: u.tag ?? randomInt(10_000) })
        .where(eq(users.id, userId));
    } catch (e) {
      if ((e as { cause?: { code?: string } }).cause?.code !== '23505') throw e;
    }
  }
  throw new Error('could not draw a free friend code');
}

/**
 * Backlog C06 (spec §25 З452): the user's tag alone, drawn on first use like in `codeOf` (crypto, not unique). The
 * friend code is not drawn here: it still comes with the friends list.
 */
export async function tagOf(db: Db, userId: string): Promise<number> {
  await db
    .update(users)
    .set({ tag: randomInt(10_000) })
    .where(and(eq(users.id, userId), isNull(users.tag)));
  const [u] = await db.select({ tag: users.tag }).from(users).where(eq(users.id, userId));
  if (u?.tag == null) throw new Error('no such user');
  return u.tag;
}

/**
 * D310: «Змінити мій код». A new code is drawn (crypto) and the old one stops working at once; the tag stays.
 * Requests already open are not touched: the player declines or blocks them.
 */
export async function changeCode(db: Db, userId: string): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = drawCode();
    try {
      const rows = await db
        .update(users)
        .set({ friendCode: code })
        .where(eq(users.id, userId))
        .returning({ id: users.id });
      if (rows.length === 0) throw new Error('no such user');
      return code;
    } catch (e) {
      if ((e as { cause?: { code?: string } }).cause?.code !== '23505') throw e;
    }
  }
  throw new Error('could not draw a free friend code');
}

/** Both users held seats in one match, whatever its state (D310 «з ким грав»). */
async function playedTogether(db: Pick<Db, 'select'>, a: string, b: string): Promise<boolean> {
  const rows = await db
    .select({ matchId: matchSeats.matchId })
    .from(matchSeats)
    .where(inArray(matchSeats.userId, [a, b]))
    .groupBy(matchSeats.matchId)
    .having(sql`count(distinct ${matchSeats.userId}) = 2`)
    .limit(1);
  return rows.length > 0;
}

export async function areFriends(db: Db, a: string, b: string): Promise<boolean> {
  const p = pair(a, b);
  const rows = await db
    .select({ x: friendships.userLo })
    .from(friendships)
    .where(and(eq(friendships.userLo, p.userLo), eq(friendships.userHi, p.userHi)));
  return rows.length > 0;
}

/** A block between the two, in either direction. */
export async function blockedEither(
  db: Pick<Db, 'select'>,
  a: string,
  b: string,
): Promise<boolean> {
  const rows = await db
    .select({ x: blocks.blocker })
    .from(blocks)
    .where(
      or(
        and(eq(blocks.blocker, a), eq(blocks.blocked, b)),
        and(eq(blocks.blocker, b), eq(blocks.blocked, a)),
      ),
    );
  return rows.length > 0;
}

/** Users among `others` that have a block with `userId` in either direction (room joins, #110 decision 5). */
export async function blockedAmong(
  db: Pick<Db, 'select'>,
  userId: string,
  others: readonly string[],
): Promise<string[]> {
  if (others.length === 0) return [];
  const rows = await db
    .select({ blocker: blocks.blocker, blocked: blocks.blocked })
    .from(blocks)
    .where(
      or(
        and(eq(blocks.blocker, userId), inArray(blocks.blocked, [...others])),
        and(eq(blocks.blocked, userId), inArray(blocks.blocker, [...others])),
      ),
    );
  return [...new Set(rows.map((r) => (r.blocker === userId ? r.blocked : r.blocker)))];
}

/**
 * Both users hold human seats in this match, and it is still going or finished within 7 days. A request from the
 * player card during the match counts (scenario audit r1 group 4 H6: it was refused and the button just vanished).
 */
async function sharedRecentMatch(
  db: Db,
  a: string,
  b: string,
  matchId: string,
  now: Date,
): Promise<boolean> {
  const [m] = await db
    .select({ status: matches.status, finishedAt: matches.finishedAt })
    .from(matches)
    .where(eq(matches.id, matchId));
  if (m === undefined) return false;
  if (m.status !== 'playing' && m.status !== 'paused') {
    if (m.status !== 'finished' || m.finishedAt === null) return false;
    if (now.getTime() - m.finishedAt.getTime() > AFTER_GAME_MS) return false;
  }
  const seats = await db
    .select({ userId: matchSeats.userId })
    .from(matchSeats)
    .where(and(eq(matchSeats.matchId, matchId), inArray(matchSeats.userId, [a, b])));
  const ids = new Set(seats.map((s) => s.userId));
  return ids.has(a) && ids.has(b);
}

/**
 * Scenario audit r2 group 4 H-1: who a shared `/f/{code}` link adds, for the card that opens with it. `null` for an
 * unknown or deleted code and for a block either way (answered alike, as `sendRequest` does). The nick and tag are
 * shown only for an owner anyone may send a request to (D310 «all»), and never for a 13–17 owner (D191, D336).
 */
export type CodeOwner =
  | { readonly own: true }
  | { readonly own: false; readonly nick: string | null; readonly tag: number | null };

export async function ownerOfCode(
  db: Db,
  me: string,
  raw: string,
  now: Date,
): Promise<CodeOwner | null> {
  const [owner] = await db
    .select({
      id: users.id,
      nick: users.nick,
      tag: users.tag,
      deletionAt: users.deletionAt,
      minorUntil: users.minorUntil,
      friendRequestsFrom: users.friendRequestsFrom,
    })
    .from(users)
    .where(eq(users.friendCode, normalizeCode(raw)));
  if (owner === undefined || owner.deletionAt !== null) return null;
  if (owner.id === me) return { own: true };
  if (await blockedEither(db, me, owner.id)) return null;
  const named = !isMinor(owner, now) && requestsFromOf(owner, now) === 'all';
  return { own: false, nick: named ? owner.nick : null, tag: named ? owner.tag : null };
}

/**
 * D183 request. Refusals: own code, no such code (also when blocked either way or the target is pending deletion),
 * already friends, an open request from this user, no shared match ≤ 7 days, 20 a day. A decline less than 14 days
 * ago is stored silently as declined and answered like a sent request. A request crossing an open one from the
 * other side makes them friends at once.
 */
export async function sendRequest(
  db: Db,
  fromId: string,
  input: RequestInput,
  now: Date,
): Promise<RequestResult> {
  let toId: string;
  if (input.source === 'after_game') {
    toId = input.toUserId;
    if (toId === fromId) return { refused: 'notShared' };
    if (!(await sharedRecentMatch(db, fromId, toId, input.matchId, now)))
      return { refused: 'notShared' };
  } else {
    const code = normalizeCode(input.code);
    const [target] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.friendCode, code));
    if (target === undefined) return { refused: 'notFound' };
    if (target.id === fromId) return { refused: 'ownCode' };
    toId = target.id;
  }
  const [to] = await db
    .select({
      deletionAt: users.deletionAt,
      friendRequestsFrom: users.friendRequestsFrom,
      minorUntil: users.minorUntil,
    })
    .from(users)
    .where(eq(users.id, toId));
  const [from] = await db
    .select({ isAnonymous: users.isAnonymous, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, fromId));
  if (to === undefined || to.deletionAt !== null) return { refused: 'notFound' };
  if (await blockedEither(db, fromId, toId))
    return { refused: input.source === 'after_game' ? 'notShared' : 'notFound' };
  if (await areFriends(db, fromId, toId)) return { refused: 'alreadyFriends' };

  try {
    return await db.transaction(async (tx) => {
      // Code security audit r3 L4 (D436): the sender's daily counts and the receiver's ceiling see each other's
      // parallel requests: both rows are locked first, in id order, so two requests between the same pair cannot
      // deadlock (the receiver's lock below is then already held).
      await tx
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.id, [fromId, toId]))
        .orderBy(asc(users.id))
        .for('no key update');
      // Requests past their 14 days are closed here, so the open-pair index lets a new one in.
      await tx
        .update(friendRequests)
        .set({ decidedAt: now, result: 'expired' })
        .where(
          and(
            isNull(friendRequests.decidedAt),
            lt(friendRequests.expiresAt, now),
            or(
              and(eq(friendRequests.fromUser, fromId), eq(friendRequests.toUser, toId)),
              and(eq(friendRequests.fromUser, toId), eq(friendRequests.toUser, fromId)),
            ),
          ),
        );
      const open = await tx
        .select({ id: friendRequests.id, fromUser: friendRequests.fromUser })
        .from(friendRequests)
        .where(
          and(
            isNull(friendRequests.decidedAt),
            or(
              and(eq(friendRequests.fromUser, fromId), eq(friendRequests.toUser, toId)),
              and(eq(friendRequests.fromUser, toId), eq(friendRequests.toUser, fromId)),
            ),
          ),
        );
      if (open.some((r) => r.fromUser === fromId)) return { refused: 'requestOpen' as const };
      const crossing = open.find((r) => r.fromUser === toId);
      const sentToday = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(friendRequests)
        .where(
          and(
            eq(friendRequests.fromUser, fromId),
            gt(friendRequests.createdAt, new Date(now.getTime() - DAY)),
          ),
        );
      // Answering a crossing request accepts it, so the daily limit does not apply to it.
      if (crossing === undefined && (sentToday[0]?.n ?? 0) >= REQUESTS_PER_DAY)
        return { refused: 'limit' as const };
      // D310: a fresh guest sends few code requests (new guests are cheap, a known code is not a key).
      const freshGuest =
        from !== undefined &&
        from.isAnonymous &&
        now.getTime() - from.createdAt.getTime() < FRESH_GUEST_MS;
      if (crossing === undefined && input.source !== 'after_game' && freshGuest) {
        const byCodeToday = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(friendRequests)
          .where(
            and(
              eq(friendRequests.fromUser, fromId),
              inArray(friendRequests.source, ['code', 'link']),
              gt(friendRequests.createdAt, new Date(now.getTime() - DAY)),
            ),
          );
        if ((byCodeToday[0]?.n ?? 0) >= FRESH_GUEST_REQUESTS) return { refused: 'limit' as const };
      }
      if (crossing === undefined) {
        // D310: the receiver's choice, then a ceiling of open incoming requests.
        const mode = requestsFromOf(to, now);
        if (mode === 'off') return { refused: 'closed' as const };
        if (mode === 'played' && !(await playedTogether(tx, fromId, toId)))
          return { refused: 'closed' as const };
        // D354: requests to one receiver count one at a time (the row lock holds until this one is stored), so
        // parallel requests cannot all pass a count that does not see each other.
        await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, toId))
          .for('no key update');
        // D354: guests and accounts have a ceiling each, so cheap new guests cannot fill it for real players.
        const waiting = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(friendRequests)
          .innerJoin(users, eq(users.id, friendRequests.fromUser))
          .where(
            and(
              eq(friendRequests.toUser, toId),
              isNull(friendRequests.decidedAt),
              gt(friendRequests.expiresAt, now),
              eq(users.isAnonymous, from?.isAnonymous === true),
            ),
          );
        if ((waiting[0]?.n ?? 0) >= MAX_OPEN_INCOMING) return { refused: 'closed' as const };
      }

      if (crossing !== undefined) {
        await tx
          .update(friendRequests)
          .set({ decidedAt: now, result: 'accepted' })
          .where(eq(friendRequests.id, crossing.id));
        await tx.insert(friendRequests).values({
          fromUser: fromId,
          toUser: toId,
          source: input.source,
          matchId: input.source === 'after_game' ? input.matchId : null,
          createdAt: now,
          expiresAt: now,
          decidedAt: now,
          result: 'accepted',
        });
        await tx
          .insert(friendships)
          .values({ ...pair(fromId, toId), since: now })
          .onConflictDoNothing();
        // #113 S05 «Коло друзів»: counted on the friendship, not after a match.
        await onFriendsChanged(tx, fromId, now);
        await onFriendsChanged(tx, toId, now);
        return { ok: 'accepted' as const };
      }

      const declined = await tx
        .select({ x: friendRequests.id })
        .from(friendRequests)
        .where(
          and(
            eq(friendRequests.fromUser, fromId),
            eq(friendRequests.toUser, toId),
            eq(friendRequests.result, 'declined'),
            gt(friendRequests.decidedAt, new Date(now.getTime() - DECLINE_COOLDOWN_MS)),
            // Requests swallowed during the cooldown are stored already expired; they do not restart it.
            gt(friendRequests.expiresAt, friendRequests.createdAt),
          ),
        );
      const silent = declined.length > 0;
      await tx.insert(friendRequests).values({
        fromUser: fromId,
        toUser: toId,
        source: input.source,
        matchId: input.source === 'after_game' ? input.matchId : null,
        createdAt: now,
        ...(silent
          ? { expiresAt: now, decidedAt: now, result: 'declined' }
          : { expiresAt: new Date(now.getTime() + REQUEST_TTL_MS) }),
      });
      return { ok: 'sent' as const };
    });
  } catch (e) {
    // Two identical requests at once: the open-pair index lets one in, the other is the same request.
    if ((e as { cause?: { code?: string } }).cause?.code === '23505')
      return { refused: 'requestOpen' };
    throw e;
  }
}

/** Accepts or declines an open request addressed to `userId`; false when there is none. */
export async function decide(
  db: Db,
  userId: string,
  requestId: string,
  accept: boolean,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [r] = await tx
      .update(friendRequests)
      .set({ decidedAt: now, result: accept ? 'accepted' : 'declined' })
      .where(
        and(
          eq(friendRequests.id, requestId),
          eq(friendRequests.toUser, userId),
          isNull(friendRequests.decidedAt),
          gt(friendRequests.expiresAt, now),
        ),
      )
      .returning({ fromUser: friendRequests.fromUser });
    if (r === undefined) return false;
    if (accept && (await blockedEither(tx, userId, r.fromUser))) {
      await tx
        .update(friendRequests)
        .set({ result: 'cancelled' })
        .where(eq(friendRequests.id, requestId));
      return false;
    }
    if (accept) {
      await tx
        .insert(friendships)
        .values({ ...pair(userId, r.fromUser), since: now })
        .onConflictDoNothing();
      await onFriendsChanged(tx, userId, now);
      await onFriendsChanged(tx, r.fromUser, now);
    }
    return true;
  });
}

/** Silent removal (decision 4); open room invites between them go too (decision 7). */
export async function removeFriend(
  db: Db,
  userId: string,
  otherId: string,
  now: Date = new Date(),
): Promise<void> {
  const p = pair(userId, otherId);
  await db.transaction(async (tx) => {
    await tx
      .delete(friendships)
      .where(and(eq(friendships.userLo, p.userLo), eq(friendships.userHi, p.userHi)));
    await tx
      .update(invites)
      .set({ usedAt: now })
      .where(
        and(
          eq(invites.kind, 'friend'),
          isNull(invites.usedAt),
          or(
            and(eq(invites.createdBy, userId), eq(invites.toUser, otherId)),
            and(eq(invites.createdBy, otherId), eq(invites.toUser, userId)),
          ),
        ),
      );
  });
}

/** Decision 5: block = no friendship, no open requests either way, no status, no invites, no shared waiting room. */
/** Returns true when the block is new (a repeated block changes nothing). */
export async function block(
  db: Db,
  userId: string,
  otherId: string,
  now: Date,
  aliasScope: string | null = null,
): Promise<boolean> {
  if (userId === otherId) return false;
  return db.transaction(async (tx) => {
    const scope = aliasScope ?? (await sharedAliasScope(tx, userId, otherId));
    const added = await tx
      .insert(blocks)
      .values({ blocker: userId, blocked: otherId, createdAt: now, aliasScope: scope })
      .onConflictDoNothing()
      .returning({ blocker: blocks.blocker });
    const p = pair(userId, otherId);
    await tx
      .delete(friendships)
      .where(and(eq(friendships.userLo, p.userLo), eq(friendships.userHi, p.userHi)));
    await tx
      .update(friendRequests)
      .set({ decidedAt: now, result: 'cancelled' })
      .where(
        and(
          isNull(friendRequests.decidedAt),
          or(
            and(eq(friendRequests.fromUser, userId), eq(friendRequests.toUser, otherId)),
            and(eq(friendRequests.fromUser, otherId), eq(friendRequests.toUser, userId)),
          ),
        ),
      );
    // #110 decision 7: open room invites between them go too.
    await tx
      .update(invites)
      .set({ usedAt: now })
      .where(
        and(
          eq(invites.kind, 'friend'),
          isNull(invites.usedAt),
          or(
            and(eq(invites.createdBy, userId), eq(invites.toUser, otherId)),
            and(eq(invites.createdBy, otherId), eq(invites.toUser, userId)),
          ),
        ),
      );
    return added.length > 0;
  });
}

/**
 * Scenario audit r1 group 4 M6: the user lifts their own block. Only the blocker's row goes (a block from the other
 * side stays); friendship, requests and invites cancelled by the block do not come back. True when a row went.
 */
export async function unblock(db: Db, userId: string, otherId: string): Promise<boolean> {
  const gone = await db
    .delete(blocks)
    .where(and(eq(blocks.blocker, userId), eq(blocks.blocked, otherId)))
    .returning({ blocker: blocks.blocker });
  return gone.length > 0;
}

export type ReportKind = 'nick' | 'request' | 'invite' | 'behavior' | 'other';

/** Decision 5: a row for moderation, nothing visible. The nick is kept as it was. */
/** A second report of the same kind on the same player within this window is not stored again. */
const REPORT_REPEAT_MS = 24 * 60 * 60_000;

export async function report(
  db: Db,
  reporter: string,
  target: string,
  kind: ReportKind,
  matchId: string | null,
  now: Date,
): Promise<boolean> {
  const [t] = await db.select({ nick: users.nick }).from(users).where(eq(users.id, target));
  if (t === undefined || target === reporter) return false;
  // One open report of a kind per pair and nick a day: a repeat is accepted and changes nothing.
  const [repeat] = await db
    .select({ id: reports.id })
    .from(reports)
    .where(
      and(
        eq(reports.reporter, reporter),
        eq(reports.targetUser, target),
        eq(reports.kind, kind),
        // A report already closed, or of an earlier nick, does not cover this one: moderation must see it.
        eq(reports.status, 'open'),
        eq(reports.targetNick, t.nick),
        gt(reports.createdAt, new Date(now.getTime() - REPORT_REPEAT_MS)),
      ),
    )
    .limit(1);
  if (repeat !== undefined) return true;
  await db.insert(reports).values({
    reporter,
    targetUser: target,
    targetNick: t.nick,
    kind,
    matchId,
    createdAt: now,
  });
  return true;
}

/** When this process last wrote a user's `last_seen_at`, per database; ms by user id. */
const touched = new WeakMap<Db, Map<string, number>>();
/** Past this many users the times are forgotten; the next touch of each asks the database again. */
const TOUCHED_MAX = 10_000;

/**
 * Decision 6: writes `last_seen_at` at most every `TOUCH_EVERY_MS`. З870: the stored time is never older than the one
 * remembered here, so within that window the update would change nothing and is not sent (the inbox asks every 10 s).
 */
export async function touch(db: Db, userId: string, now: Date): Promise<void> {
  let seen = touched.get(db);
  if (seen === undefined) touched.set(db, (seen = new Map()));
  const at = now.getTime();
  const last = seen.get(userId);
  if (last !== undefined && last >= at - TOUCH_EVERY_MS) return;
  if (seen.size >= TOUCHED_MAX) seen.clear();
  // Before the write: the hub's requests come together, and the second one would only wait for the first one's lock.
  seen.set(userId, at);
  let wrote = false;
  try {
    wrote = await writeLastSeen(db, userId, now);
  } finally {
    // Nothing written (another process wrote lately, or an error): the stored time is not the one remembered.
    if (!wrote) seen.delete(userId);
  }
}

async function writeLastSeen(db: Db, userId: string, now: Date): Promise<boolean> {
  const rows = await db
    .update(users)
    .set({ lastSeenAt: now })
    .where(
      and(
        eq(users.id, userId),
        or(
          isNull(users.lastSeenAt),
          lt(users.lastSeenAt, new Date(now.getTime() - TOUCH_EVERY_MS)),
        ),
      ),
    )
    .returning({ id: users.id });
  return rows.length > 0;
}

export type FriendStatus =
  | { readonly kind: 'online' }
  | { readonly kind: 'inMatch'; readonly minutes: number }
  | { readonly kind: 'lastSeen'; readonly days: number }
  | { readonly kind: 'hidden' };

export interface FriendRow {
  readonly userId: string;
  readonly nick: string;
  readonly tag: number | null;
  readonly since: string;
  readonly status: FriendStatus;
}

export interface IncomingRequest {
  readonly id: string;
  readonly fromUserId: string;
  /** A 13–17 sender's alias until the request is accepted (D191, D431, D1050): a sender is not a friend yet. */
  readonly nick: string;
  readonly tag: number | null;
  readonly source: RequestSource;
  readonly createdAt: string;
}

/** Status of one user as their friend sees it (decision 6). */
export function statusOf(
  u: {
    showOnline: boolean;
    lastSeenAt: Date | null;
    /** D191: a 13–17 player's status is off, whatever the setting says. */
    minorUntil?: Date | null;
    /** Holds a seat in a live room (a socket), decision 6. */
    connected?: boolean;
  },
  playingSince: Date | null,
  now: Date,
): FriendStatus {
  if (!u.showOnline || (u.minorUntil != null && u.minorUntil > now)) return { kind: 'hidden' };
  if (playingSince !== null)
    return {
      kind: 'inMatch',
      minutes: Math.max(0, Math.floor((now.getTime() - playingSince.getTime()) / MIN)),
    };
  if (
    u.connected === true ||
    (u.lastSeenAt !== null && now.getTime() - u.lastSeenAt.getTime() <= ONLINE_MS)
  )
    return { kind: 'online' };
  if (u.lastSeenAt === null) return { kind: 'hidden' };
  return { kind: 'lastSeen', days: Math.floor((now.getTime() - u.lastSeenAt.getTime()) / DAY) };
}

/** When each of `ids` started the match they now play (a seat in a `playing` match), if any. */
async function playingSince(db: Db, ids: readonly string[]): Promise<Map<string, Date>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ userId: matchSeats.userId, startedAt: matches.startedAt })
    .from(matchSeats)
    .innerJoin(matches, eq(matches.id, matchSeats.matchId))
    .where(and(inArray(matchSeats.userId, [...ids]), eq(matches.status, 'playing')));
  const out = new Map<string, Date>();
  for (const r of rows) {
    if (r.userId === null || r.startedAt === null) continue;
    const prev = out.get(r.userId);
    if (prev === undefined || r.startedAt > prev) out.set(r.userId, r.startedAt);
  }
  return out;
}

export async function friendsOf(
  db: Db,
  userId: string,
  now: Date,
  connected: (id: string) => boolean = () => false,
): Promise<FriendRow[]> {
  const rows = await db
    .select({
      userId: users.id,
      nick: users.nick,
      tag: users.tag,
      showOnline: users.showOnline,
      lastSeenAt: users.lastSeenAt,
      minorUntil: users.minorUntil,
      since: friendships.since,
    })
    .from(friendships)
    .innerJoin(
      users,
      sql`${users.id} = case when ${friendships.userLo} = ${userId} then ${friendships.userHi} else ${friendships.userLo} end`,
    )
    .where(or(eq(friendships.userLo, userId), eq(friendships.userHi, userId)));
  const playing = await playingSince(
    db,
    rows.map((r) => r.userId),
  );
  return rows.map((r) => ({
    userId: r.userId,
    nick: r.nick,
    tag: r.tag,
    since: r.since.toISOString(),
    status: statusOf({ ...r, connected: connected(r.userId) }, playing.get(r.userId) ?? null, now),
  }));
}

/** D323: the list shows this many latest blocks. */
export const BLOCKED_LIST_MAX = 200;

export interface BlockedRow {
  readonly userId: string;
  /** A 13–17 player's alias (D191, D336, D431): a blocked player is never a confirmed friend. Null = no name. */
  readonly nick: string | null;
  readonly tag: number | null;
}

/**
 * Safety audit r1 M2 (D323): the players this user blocked, latest first, so a block can be lifted later. Accounts
 * being deleted are left out.
 */
/** D431: a 13–17 row by its alias; the tag is there only when the player has one, so it tells nothing either. */
function aliasRow(
  userId: string,
  a: { nick: string; tag: number },
  tag: number | null,
): BlockedRow {
  return { userId, nick: a.nick, tag: tag === null ? null : a.tag };
}

/**
 * Code security r4 L2 (D638): the alias scope of the latest match both sat in (a rematch's is the match it follows,
 * D438), so the blocked list names a 13–17 player as that match did; null when they shared none. With `until`, the
 * latest one created by then.
 */
async function sharedAliasScope(
  tx: Pick<Tx, 'execute'>,
  a: string,
  b: string,
  until: Date | null = null,
): Promise<string | null> {
  const r = await tx.execute<{ scope: string }>(
    sql`select coalesce(m.alias_scope::text, m.id::text) as scope
      from match_seats x join match_seats y on y.match_id = x.match_id
      join matches m on m.id = x.match_id
      where x.user_id = ${a} and y.user_id = ${b}
        ${until === null ? sql`` : sql`and m.created_at <= ${until.toISOString()}::timestamptz`}
      order by m.created_at desc limit 1`,
  );
  return r.rows[0]?.scope ?? null;
}

/** The scope of a 13–17 player's alias in this user's lists when the two shared no match (D638, D1050). */
const listScope = (userId: string): string => `blocked:${userId}`;

/**
 * D1050: the alias scope a request keeps while it is open: the match it was sent from, or for a code or a link the
 * latest match both sat in by then; the receiver's lists' own scope when they shared none.
 */
async function requestAliasScope(
  db: Db,
  r: { fromUser: string; toUser: string; matchId: string | null; createdAt: Date },
): Promise<string> {
  if (r.matchId === null)
    return (await sharedAliasScope(db, r.toUser, r.fromUser, r.createdAt)) ?? listScope(r.toUser);
  const [m] = await db
    .select({ aliasScope: matches.aliasScope })
    .from(matches)
    .where(eq(matches.id, r.matchId));
  return m?.aliasScope ?? r.matchId;
}

/** D1050: the scope of the open request from `fromId`, so a block from its row keeps the name it had; else null. */
export async function openRequestAliasScope(
  db: Db,
  userId: string,
  fromId: string,
  now: Date,
): Promise<string | null> {
  const [r] = await db
    .select()
    .from(friendRequests)
    .where(
      and(
        eq(friendRequests.fromUser, fromId),
        eq(friendRequests.toUser, userId),
        isNull(friendRequests.decidedAt),
        gt(friendRequests.expiresAt, now),
      ),
    );
  return r === undefined ? null : requestAliasScope(db, r);
}

export async function blockedOf(db: Db, userId: string, now = new Date()): Promise<BlockedRow[]> {
  const rows = await db
    .select({
      userId: users.id,
      nick: users.nick,
      tag: users.tag,
      minorUntil: users.minorUntil,
      aliasScope: blocks.aliasScope,
    })
    .from(blocks)
    .innerJoin(users, eq(users.id, blocks.blocked))
    .where(and(eq(blocks.blocker, userId), isNull(users.deletionAt)))
    .orderBy(desc(blocks.createdAt))
    .limit(BLOCKED_LIST_MAX);
  return rows.map((r) =>
    isMinor(r, now)
      ? aliasRow(
          r.userId,
          minorAlias(r.userId, r.aliasScope ?? listScope(userId), aliasLocale(r.nick)),
          r.tag,
        )
      : { userId: r.userId, nick: r.nick, tag: r.tag },
  );
}

/** Open requests to this user, newest first; a 13–17 sender is named by an alias until accepted (D1050). */
export async function incomingOf(db: Db, userId: string, now: Date): Promise<IncomingRequest[]> {
  const rows = await db
    .select({
      id: friendRequests.id,
      fromUserId: friendRequests.fromUser,
      nick: users.nick,
      tag: users.tag,
      minorUntil: users.minorUntil,
      matchId: friendRequests.matchId,
      source: friendRequests.source,
      createdAt: friendRequests.createdAt,
    })
    .from(friendRequests)
    .innerJoin(users, eq(users.id, friendRequests.fromUser))
    .where(
      and(
        eq(friendRequests.toUser, userId),
        isNull(friendRequests.decidedAt),
        gt(friendRequests.expiresAt, now),
      ),
    )
    .orderBy(desc(friendRequests.createdAt));
  return Promise.all(
    rows.map(async (r) => {
      let named = { nick: r.nick, tag: r.tag };
      if (isMinor(r, now)) {
        const request = { ...r, fromUser: r.fromUserId, toUser: userId };
        const scope = await requestAliasScope(db, request);
        const alias = minorAlias(r.fromUserId, scope, aliasLocale(r.nick));
        named = { nick: alias.nick, tag: r.tag === null ? null : alias.tag };
      }
      return {
        id: r.id,
        fromUserId: r.fromUserId,
        ...named,
        source: r.source as RequestSource,
        createdAt: r.createdAt.toISOString(),
      };
    }),
  );
}

export interface RecentPlayer {
  readonly userId: string;
  /** A 13–17 player's alias from that match (D191, D336, D431): the nick hidden in the room stays hidden after it. */
  readonly nick: string | null;
  readonly tag: number | null;
  /** Shared match for a one-tap after-game request; null when it ended more than 7 days ago (needs the code). */
  readonly matchId: string | null;
}

/** Decision 8: humans of the user's last 10 finished matches, without friends and blocks, newest first. */
export async function recentPlayers(db: Db, userId: string, now: Date): Promise<RecentPlayer[]> {
  return (await recentOf(db, userId, now)).map((r) => r.player);
}

/** D771: `recentPlayers` as the client gets it: `userId` is the seat reference `userOfRef` reads back. */
export async function recentPlayersView(
  db: Db,
  userId: string,
  now: Date,
): Promise<RecentPlayer[]> {
  return (await recentOf(db, userId, now)).map((r) => ({ ...r.player, userId: r.ref }));
}

async function recentOf(
  db: Db,
  userId: string,
  now: Date,
): Promise<{ player: RecentPlayer; ref: string }[]> {
  const mine = await db
    .select({
      matchId: matches.id,
      createdAt: matches.createdAt,
      finishedAt: matches.finishedAt,
      aliasScope: matches.aliasScope,
    })
    .from(matchSeats)
    .innerJoin(matches, eq(matches.id, matchSeats.matchId))
    .where(and(eq(matchSeats.userId, userId), eq(matches.status, 'finished')))
    .orderBy(desc(matches.finishedAt))
    .limit(RECENT_MATCHES);
  if (mine.length === 0) return [];
  const others = await db
    .select({
      matchId: matchSeats.matchId,
      seat: matchSeats.seat,
      userId: users.id,
      nick: users.nick,
      tag: users.tag,
      minorUntil: users.minorUntil,
    })
    .from(matchSeats)
    .innerJoin(users, eq(users.id, matchSeats.userId))
    .where(
      and(
        inArray(
          matchSeats.matchId,
          mine.map((m) => m.matchId),
        ),
        ne(matchSeats.userId, userId),
        isNull(users.deletionAt),
      ),
    );
  const excluded = new Set([
    ...(await friendsOf(db, userId, now)).map((f) => f.userId),
    ...(await blockedAmong(
      db,
      userId,
      others.map((o) => o.userId),
    )),
  ]);
  const order = new Map(mine.map((m, i) => [m.matchId, i]));
  const finished = new Map(mine.map((m) => [m.matchId, m.finishedAt]));
  const created = new Map(mine.map((m) => [m.matchId, m.createdAt]));
  // D438: a rematch's alias comes from the match it followed, as the room showed it.
  const scopes = new Map(mine.map((m) => [m.matchId, m.aliasScope ?? m.matchId]));
  const seen = new Set<string>();
  const out: { player: RecentPlayer; ref: string }[] = [];
  for (const o of [...others].sort(
    (a, b) => (order.get(a.matchId) ?? 0) - (order.get(b.matchId) ?? 0),
  )) {
    if (excluded.has(o.userId) || seen.has(o.userId)) continue;
    seen.add(o.userId);
    const end = finished.get(o.matchId) ?? null;
    // З750: as of the match: turning 18 since does not put the nick beside the alias a past match still shows.
    const minor = isMinor(o, created.get(o.matchId) ?? now);
    // D431: the alias this player had in that match, not an empty nick that would tell 13–17 apart.
    const scope = scopes.get(o.matchId) ?? o.matchId;
    const alias = minor ? minorAlias(o.userId, scope, aliasLocale(o.nick)) : null;
    out.push({
      player: {
        userId: o.userId,
        nick: alias === null ? o.nick : alias.nick,
        tag: alias === null || o.tag === null ? o.tag : alias.tag,
        matchId: end !== null && now.getTime() - end.getTime() <= AFTER_GAME_MS ? o.matchId : null,
      },
      ref: seatRef(o.matchId, o.seat),
    });
  }
  return out;
}

/** Decision 4: open requests past their 14 days are closed (daily job). */
export async function expireRequests(db: Db, now: Date): Promise<number> {
  const rows = await db
    .update(friendRequests)
    .set({ decidedAt: now, result: 'expired' })
    .where(and(isNull(friendRequests.decidedAt), lt(friendRequests.expiresAt, now)))
    .returning({ id: friendRequests.id });
  return rows.length;
}
