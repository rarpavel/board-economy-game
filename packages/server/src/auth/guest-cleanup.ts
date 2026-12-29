/**
 * D88: guests that never sat in a match are deleted 7 days after they were created; their sessions go with them
 * (sessions.user_id cascades). A guest with a `match_seats` row stays: the seat links the match to it (D90).
 * The daily run is the `guestsWithoutMatches` rule of the retention runner (#122), in batches; this is the same
 * rule in one go. Both delete through the registry (`deleteUsersIn`), as for an account: a report keeps no nick of a
 * deleted guest longer than of a deleted account (D341, D430).
 */
import { and, eq, lt, notExists } from 'drizzle-orm';
import { deleteUsersIn } from '../accounts/delete.ts';
import type { Db } from '../db/client.ts';
import { matchSeats, users } from '../db/schema.ts';

export const GUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Deletes stale guests as of `now`; returns how many went. */
export async function deleteStaleGuests(db: Db, now: Date): Promise<number> {
  return db.transaction(async (tx) => {
    const stale = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.isAnonymous, true),
          lt(users.createdAt, new Date(now.getTime() - GUEST_TTL_MS)),
          notExists(
            tx
              .select({ one: matchSeats.seat })
              .from(matchSeats)
              .where(eq(matchSeats.userId, users.id)),
          ),
        ),
      )
      .for('update', { skipLocked: true });
    return deleteUsersIn(
      tx,
      stale.map((u) => u.id),
      'expired',
    );
  });
}
