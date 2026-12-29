/**
 * Spec §25 З730 (D990): «Зіграти ще раз разом» on the hub. The company is the people of the user's latest finished
 * match with a friend, and only those who are friends now and can be invited now (`inviteFriend` still checks each):
 * strangers of that match are never named. A 13–17 user gets none: the row is a nudge (spec 121 decision 6).
 */
import { and, asc, desc, eq, gt, inArray, isNull, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { minorPolicy } from '../accounts/minor.ts';
import type { Db } from '../db/client.ts';
import { matchSeats, matches, users } from '../db/schema.ts';
import { blockedAmong, friendsOf } from './friends.ts';

/** A company that last played longer ago is no longer offered. */
export const COMPANY_MS = 30 * 24 * 60 * 60_000;

export interface Company {
  /** Seats of that match, bots included: the new room has as many. */
  readonly seats: number;
  readonly friends: readonly { readonly userId: string; readonly nick: string }[];
}

export async function companyOf(
  db: Db,
  user: { readonly id: string; readonly minorUntil?: Date | string | null | undefined },
  now: Date,
): Promise<Company | null> {
  if (!minorPolicy(user, now).nudges) return null;
  const friends = new Map((await friendsOf(db, user.id, now)).map((f) => [f.userId, f]));
  if (friends.size === 0) return null;
  const mine = alias(matchSeats, 'mine');
  const [last] = await db
    .select({ id: matches.id, seats: matches.seats })
    .from(mine)
    .innerJoin(matches, eq(matches.id, mine.matchId))
    .innerJoin(
      matchSeats,
      and(eq(matchSeats.matchId, mine.matchId), inArray(matchSeats.userId, [...friends.keys()])),
    )
    .where(
      and(
        eq(mine.userId, user.id),
        eq(matches.status, 'finished'),
        gt(matches.finishedAt, new Date(now.getTime() - COMPANY_MS)),
      ),
    )
    .orderBy(desc(matches.finishedAt))
    .limit(1);
  if (last === undefined) return null;
  const seated = await db
    .select({ userId: users.id })
    .from(matchSeats)
    .innerJoin(users, eq(users.id, matchSeats.userId))
    .where(
      and(
        eq(matchSeats.matchId, last.id),
        ne(matchSeats.userId, user.id),
        // An account waiting for its deletion cannot join a room.
        isNull(users.deletionAt),
      ),
    )
    .orderBy(asc(matchSeats.seat));
  const blocked = new Set(
    await blockedAmong(
      db,
      user.id,
      seated.map((s) => s.userId),
    ),
  );
  const able = seated.flatMap(({ userId }) => {
    const f = friends.get(userId);
    // «У партії» only as the friend shows it (decision 6): a hidden one is offered like anyone else.
    return f === undefined || blocked.has(userId) || f.status.kind === 'inMatch'
      ? []
      : [{ userId, nick: f.nick }];
  });
  return able.length === 0 ? null : { seats: last.seats, friends: able };
}
