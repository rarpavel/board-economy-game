/**
 * D88: guests that never sat in a match are deleted 7 days after they were created; their sessions go with them
 * (sessions.user_id cascades). A guest with a `match_seats` row stays: the seat links the match to it (D90).
 */
import { and, eq, lt, notExists } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchSeats, users } from '../db/schema.ts';

export const GUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** The job runs once a day (one machine at launch, ADR 0006). */
export const GUEST_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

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

/** Runs the cleanup now and then every day; returns the stop function. */
export function startGuestCleanup(db: Db, now: () => Date = () => new Date()): () => void {
  const run = (): void => {
    deleteStaleGuests(db, now()).then(
      (n) => {
        if (n > 0) console.log(`deleted ${n} stale guests`);
      },
      (e: unknown) => console.error('guest cleanup failed', (e as Error).message),
    );
  };
  run();
  const timer = setInterval(run, GUEST_CLEANUP_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
