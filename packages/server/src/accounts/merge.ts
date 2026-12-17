/**
 * Merging a guest into an existing account (#109 decisions 3–4, D165, D176, M16): when a guest signs in with a login
 * that already has an account, the account stays and absorbs the guest. One registry of per-user steps, run in one
 * transaction with the deletion of the guest (`deleteUsersIn`, which mirrors it). Every module that stores per-user
 * data adds its merge step here with a test, next to its delete step (friends #110, goals and achievements
 * #112–#114, entitlements #119).
 */
import { eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchResults, matchSeats, userLedger, userProgress, users } from '../db/schema.ts';
import { levelOf } from '../meta/levels.ts';
import { deleteUsersIn, type Tx } from './delete.ts';

export interface MergeStep {
  readonly name: string;
  /** Moves what `from` (the guest) has into `to` (the account); `to` was read before any step ran. */
  run(tx: Tx, from: string, to: MergeTarget): Promise<void>;
}

/** The account as it was before the merge. */
export interface MergeTarget {
  readonly id: string;
  /** Guests merged into it before this one (D165: guest XP is added only for the first). */
  readonly guestMerges: number;
}

export const MERGE_STEPS: readonly MergeStep[] = [
  {
    // History: the guest's seats and results become the account's (D90: the journal holds no user ids).
    name: 'matchSeats',
    run: async (tx, from, to) => {
      await tx.update(matchSeats).set({ userId: to.id }).where(eq(matchSeats.userId, from));
    },
  },
  {
    name: 'matchResults',
    run: async (tx, from, to) => {
      await tx.update(matchResults).set({ userId: to.id }).where(eq(matchResults.userId, from));
    },
  },
  {
    // D165: guest XP is added once per account; level and stars follow the sum (#111). Later guests add nothing.
    name: 'userProgress',
    run: async (tx, from, to) => {
      if (to.guestMerges > 0) return;
      // Locked: a meta job finishing now waits, then finds the guest gone (its XP goes nowhere, not half-way).
      const [guest] = await tx
        .select()
        .from(userProgress)
        .where(eq(userProgress.userId, from))
        .for('update');
      if (guest === undefined || guest.xpTotal === 0) return;
      await tx.insert(userProgress).values({ userId: to.id }).onConflictDoNothing();
      const [account] = await tx
        .select({ xpTotal: userProgress.xpTotal })
        .from(userProgress)
        .where(eq(userProgress.userId, to.id))
        .for('update');
      const xpTotal = (account?.xpTotal ?? 0) + guest.xpTotal;
      const { level, stars } = levelOf(xpTotal);
      await tx
        .update(userProgress)
        .set({ xpTotal, level, stars, updatedAt: new Date() })
        .where(eq(userProgress.userId, to.id));
    },
  },
  {
    // #96 ledger (D165 «ledger merged»): a concept is done if either has done it; shown = the larger count.
    name: 'userLedger',
    run: async (tx, from, to) => {
      const rows = await tx.select().from(userLedger).where(eq(userLedger.userId, from));
      if (rows.length === 0) return;
      await tx
        .insert(userLedger)
        .values(
          rows.map((r) => ({ userId: to.id, concept: r.concept, shown: r.shown, done: r.done })),
        )
        .onConflictDoUpdate({
          target: [userLedger.userId, userLedger.concept],
          set: {
            shown: sql`greatest(${userLedger.shown}, excluded.shown)`,
            done: sql`${userLedger.done} or excluded.done`,
          },
        });
    },
  },
  {
    // The account keeps its nick, time zone, bot ladder and consents. Finished matches follow the repointed seats
    // (D118 «new player»); the stricter minor date wins (D191). The counter feeds D165's «once per account». A first
    // game of either uses it up for the account (#95, D176).
    name: 'users',
    run: async (tx, from, to) => {
      const [guest] = await tx
        .select({
          finished: users.finishedMatches,
          minorUntil: users.minorUntil,
          firstGameAt: users.firstGameAt,
        })
        .from(users)
        .where(eq(users.id, from));
      if (guest === undefined) return;
      await tx
        .update(users)
        .set({
          finishedMatches: sql`${users.finishedMatches} + ${guest.finished}`,
          minorUntil:
            guest.minorUntil === null
              ? sql`${users.minorUntil}`
              : sql`greatest(${users.minorUntil}, ${guest.minorUntil})`,
          guestMerges: sql`${users.guestMerges} + 1`,
          firstGameAt:
            guest.firstGameAt === null
              ? sql`${users.firstGameAt}`
              : sql`coalesce(least(${users.firstGameAt}, ${guest.firstGameAt}), ${guest.firstGameAt})`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, to.id));
    },
  },
];

export type MergeRefusal = 'same' | 'notGuest' | 'notAccount' | 'missing' | 'deleting';

/**
 * Merges the guest `fromId` into the account `toId` and deletes the guest, in one transaction. Refuses (returns the
 * reason, changes nothing) unless `fromId` is a guest and `toId` an account: an account is never merged into
 * anything. An account waiting for its deletion takes nothing either: the guest stays as it is (its own token
 * still works) instead of going down with the account in 7 days.
 */
export async function mergeGuestInto(
  db: Db,
  fromId: string,
  toId: string,
): Promise<'merged' | MergeRefusal> {
  if (fromId === toId) return 'same';
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: users.id,
        isAnonymous: users.isAnonymous,
        guestMerges: users.guestMerges,
        deletionAt: users.deletionAt,
      })
      .from(users)
      .where(inArray(users.id, [fromId, toId]))
      .for('update');
    const from = rows.find((r) => r.id === fromId);
    const to = rows.find((r) => r.id === toId);
    if (from === undefined || to === undefined) return 'missing';
    if (!from.isAnonymous) return 'notGuest';
    if (to.isAnonymous) return 'notAccount';
    if (to.deletionAt !== null) return 'deleting';
    for (const step of MERGE_STEPS) await step.run(tx, fromId, to);
    await deleteUsersIn(tx, [fromId]);
    return 'merged';
  });
}
