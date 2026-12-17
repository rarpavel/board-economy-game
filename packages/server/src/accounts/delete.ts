/**
 * Deleting a user (#109 decision 5, spec §16а, D90): one registry of per-user steps, run in the transaction that
 * deletes the `users` rows. Matches and their summaries stay without a name; Better Auth's sessions and accounts go
 * by their foreign keys. Every module that stores per-user data adds its step here with a test (friends #110,
 * entitlements #119, …), and the merge registry of #109 part 2 mirrors it.
 */
import { inArray } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchResults, matchSeats, userProgress, users } from '../db/schema.ts';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface DeleteStep {
  readonly name: string;
  run(tx: Tx, userIds: readonly string[]): Promise<void>;
}

export const DELETE_STEPS: readonly DeleteStep[] = [
  {
    // D90: the seat stays, without its user.
    name: 'matchSeats',
    run: async (tx, ids) => {
      await tx
        .update(matchSeats)
        .set({ userId: null })
        .where(inArray(matchSeats.userId, [...ids]));
    },
  },
  {
    name: 'matchResults',
    run: async (tx, ids) => {
      await tx
        .update(matchResults)
        .set({ userId: null })
        .where(inArray(matchResults.userId, [...ids]));
    },
  },
  {
    name: 'userProgress',
    run: async (tx, ids) => {
      await tx.delete(userProgress).where(inArray(userProgress.userId, [...ids]));
    },
  },
];

/** Runs every step and deletes the users inside `tx`; returns how many users went. */
export async function deleteUsersIn(tx: Tx, userIds: readonly string[]): Promise<number> {
  if (userIds.length === 0) return 0;
  for (const step of DELETE_STEPS) await step.run(tx, userIds);
  const gone = await tx
    .delete(users)
    .where(inArray(users.id, [...userIds]))
    .returning({ id: users.id });
  return gone.length;
}
