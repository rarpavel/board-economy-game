/**
 * Spec §25 З930 (D1190–D1192): who may watch a match live. The host allows it (off by default) and only friends of the
 * people at the table get in. The server switch is WATCH_FRIENDS: `on` = these rules; anything else that is set =
 * nobody watches; unset = the open spectator of the load test and the unit tests (anyone with the match id).
 */
import { and, eq, inArray, or } from 'drizzle-orm';
import { MAX_PLAYER_NICK } from '@rollisle/protocol';
import { isDeleting } from './accounts/deleting.ts';
import { isMinor } from './accounts/minor.ts';
import { isSuspended } from './auth/auth.ts';
import type { Db } from './db/client.ts';
import { friendships, users } from './db/schema.ts';
import { blockedAmong } from './friends/friends.ts';

/** A person's seat in the match; `here` = they have not left it for good. */
export interface WatchedSeat {
  readonly userId: string;
  readonly here: boolean;
}

export interface WatchRules {
  /** The nicks `viewer` may see (their own friends, by user id), or null = may not watch this table. */
  access(
    viewer: string,
    seated: readonly WatchedSeat[],
    now: Date,
  ): Promise<ReadonlyMap<string, string> | null>;
}

/** `open` = no rules, as before З930; `closed` = nobody watches. */
export type WatchGate = 'open' | 'closed' | WatchRules;

/** Watchers of all matches of one process (docs/ops/capacity.md). */
export const WATCHERS_MAX = 20;
/** New watchers are refused from this share of the match capacity; at the capacity those watching are let go. */
export const WATCH_LOAD_PERCENT = 70;
/** How often a room asks again whether its watchers may still watch. */
export const WATCH_RECHECK_MS = 30_000;
/** The final state stays with the watchers this long; then they go, so they never hold a results room open. */
export const WATCH_END_MS = 2_000;
/** A watcher whose socket has this much unsent is let go: a slow line costs the match nothing. */
export const WATCH_BACKLOG_BYTES = 256 * 1024;

export function watchGateFromEnv(env: NodeJS.ProcessEnv, db: Db | null): WatchGate {
  const v = env['WATCH_FRIENDS'];
  if (v === undefined || v === '') return 'open';
  return v === 'on' && db !== null ? friendsWatch(db) : 'closed';
}

export function friendsWatch(db: Db): WatchRules {
  return { access: (viewer, seated, now) => watchAccess(db, viewer, seated, now) };
}

/**
 * Null, always without a reason, when the viewer sits at the table, someone at it is 13–17 or being deleted, there is a
 * block either way with anyone at it, or nobody there is a friend who shows their status. The names are only of such
 * friends: any other name would tell a stranger who plays, and a missing one would tell why.
 */
export async function watchAccess(
  db: Db,
  viewer: string,
  seated: readonly WatchedSeat[],
  now: Date,
): Promise<ReadonlyMap<string, string> | null> {
  const ids = [...new Set(seated.map((s) => s.userId))];
  if (ids.length === 0 || ids.includes(viewer)) return null;
  const [people, blocked, friends] = await Promise.all([
    db
      .select({
        id: users.id,
        nick: users.nick,
        showOnline: users.showOnline,
        minorUntil: users.minorUntil,
        deletionAt: users.deletionAt,
        suspendedUntil: users.suspendedUntil,
      })
      .from(users)
      .where(inArray(users.id, [...ids, viewer])),
    blockedAmong(db, viewer, ids),
    db
      .select({ lo: friendships.userLo, hi: friendships.userHi })
      .from(friendships)
      .where(
        or(
          and(eq(friendships.userLo, viewer), inArray(friendships.userHi, ids)),
          and(eq(friendships.userHi, viewer), inArray(friendships.userLo, ids)),
        ),
      ),
  ]);
  const byId = new Map(people.map((p) => [p.id, p]));
  const me = byId.get(viewer);
  if (me === undefined || isDeleting(me) || isSuspended(me, now) || blocked.length > 0) return null;
  const mine = new Set(friends.map((f) => (f.lo === viewer ? f.hi : f.lo)));
  const names = new Map<string, string>();
  let friendHere = false;
  for (const { userId, here } of seated) {
    const p = byId.get(userId);
    if (p === undefined || isDeleting(p) || isMinor(p, now)) return null;
    if (!mine.has(userId) || !p.showOnline) continue;
    friendHere ||= here;
    if (p.nick.length > 0 && p.nick.length <= MAX_PLAYER_NICK) names.set(userId, p.nick);
  }
  return friendHere ? names : null;
}
