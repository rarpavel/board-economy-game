/**
 * D88: guests that never sat in a match are deleted 7 days after they were created; their sessions go with them
 * (sessions.user_id cascades). A guest with a `match_seats` row stays: the seat links the match to it (D90).
 * The daily run is the `guestsWithoutMatches` rule of the retention runner (#122), in batches; this is the same
 * rule in one statement.
 */
import { and, eq, lt, notExists } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchSeats, users } from '../db/schema.ts';

export const GUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Deletes stale guests as of `now`; returns how many went. */
export async function deleteStaleGuests(db: Db, now: Date): Promise<number> {
  const deleted = await db
    .delete(users)
    .where(
      and(
        eq(users.isAnonymous, true),
        lt(users.createdAt, new Date(now.getTime() - GUEST_TTL_MS)),
        notExists(
          db
            .select({ one: matchSeats.seat })
            .from(matchSeats)
            .where(eq(matchSeats.userId, users.id)),
        ),
      ),
    )
    .returning({ id: users.id });
  return deleted.length;
}
