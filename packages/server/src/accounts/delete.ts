/**
 * Deleting a user (#109 decision 5, spec §16а, D90): one registry of per-user steps, run in the transaction that
 * deletes the `users` rows. Matches and their summaries stay without a name; Better Auth's sessions and accounts go
 * by their foreign keys. Every module that stores per-user data adds its step here with a test (friends #110,
 * entitlements #119, …), and the merge registry of #109 part 2 mirrors it.
 */
import { inArray, or, sql } from 'drizzle-orm';
import { deleteEventsOf } from '../analytics/analytics.ts';
import type { Db } from '../db/client.ts';
import { dropAgeCodes } from './age-code.ts';
import {
  blocks,
  deletedUsers,
  entitlements,
  friendRequests,
  friendships,
  invites,
  leagueWeekSummaries,
  matchResults,
  matchSeats,
  moderationLog,
  reports,
  skinTrialTokens,
  skinTrials,
  skinWants,
  userAchievementSets,
  userAchievements,
  userAppearance,
  userProgress,
  userWeeklyGoals,
  users,
} from '../db/schema.ts';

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
  {
    // #110 decision 10: friendships, requests and blocks go; reports stay for moderation without the person.
    name: 'friends',
    run: async (tx, ids) => {
      const list = [...ids];
      await tx
        .delete(friendships)
        .where(or(inArray(friendships.userLo, list), inArray(friendships.userHi, list)));
      await tx
        .delete(friendRequests)
        .where(or(inArray(friendRequests.fromUser, list), inArray(friendRequests.toUser, list)));
      await tx
        .delete(blocks)
        .where(or(inArray(blocks.blocker, list), inArray(blocks.blocked, list)));
      await tx.update(reports).set({ reporter: null }).where(inArray(reports.reporter, list));
      // Safety audit r2 M5 (D341): the reported nick and the operator's text about the person go with them; the
      // rows stay for their term (retention) without anything that names who it was. Safety audit r3 M1 (D430): a
      // report still open keeps the nick, so moderation can still decide it; closing it or REPORT_GONE_TARGET_DAYS
      // clear the nick (`closeReport`, retention rule `goneReportTargets`).
      // One statement: a report closed meanwhile must not slip between an «open» and a «closed» pass with its nick.
      await tx
        .update(reports)
        .set({
          targetUser: null,
          targetNick: sql`case when ${reports.status} = 'open' then ${reports.targetNick} else '' end`,
        })
        .where(inArray(reports.targetUser, list));
      await tx
        .update(moderationLog)
        .set({ targetUser: null, reason: '' })
        .where(inArray(moderationLog.targetUser, list));
    },
  },
  {
    // #119 decision 8, #112 decision 7: entitlements, wants, trials, trial tokens and appearance go with the person.
    name: 'shop',
    run: async (tx, ids) => {
      const list = [...ids];
      await tx.delete(entitlements).where(inArray(entitlements.userId, list));
      await tx.delete(skinWants).where(inArray(skinWants.userId, list));
      await tx.delete(skinTrials).where(inArray(skinTrials.userId, list));
      await tx.delete(skinTrialTokens).where(inArray(skinTrialTokens.userId, list));
      await tx.delete(userAppearance).where(inArray(userAppearance.userId, list));
      // #113: achievements, and other players' S08 counts that name the person.
      await tx.delete(userAchievements).where(inArray(userAchievements.userId, list));
      await tx.delete(userAchievementSets).where(inArray(userAchievementSets.userId, list));
      await tx.delete(userAchievementSets).where(inArray(userAchievementSets.key, list));
      await tx.delete(userWeeklyGoals).where(inArray(userWeeklyGoals.userId, list));
      await tx.delete(leagueWeekSummaries).where(inArray(leagueWeekSummaries.userId, list));
    },
  },
  {
    // #99: the person's invites go (a room link stops previewing); so do friend invites to them (#110).
    name: 'invites',
    run: async (tx, ids) => {
      await tx
        .delete(invites)
        .where(or(inArray(invites.createdBy, [...ids]), inArray(invites.toUser, [...ids])));
    },
  },
  {
    // D766: product events are found by the pseudonymous id, which only the key can make from a user id.
    name: 'analytics',
    run: (tx, ids) => deleteEventsOf(tx, ids),
  },
  {
    // D1080: a code for a letter about a wrong age holds the user id.
    name: 'ageCodes',
    run: (tx, ids) => dropAgeCodes(tx, ids),
  },
];

/**
 * Why the users go (З830). `asked`: the person or support deleted them, so a restored backup must delete them again.
 * `expired`: a retention rule found them; it finds them again after a restore, so nothing is kept. `mergedInto`: a
 * guest whose data now belongs to an account; it is deleted again only if that account is.
 */
export type DeleteReason = 'asked' | 'expired' | { readonly mergedInto: string };

/** Runs every step and deletes the users inside `tx`; returns how many users went. */
export async function deleteUsersIn(
  tx: Tx,
  userIds: readonly string[],
  reason: DeleteReason = 'asked',
): Promise<number> {
  if (userIds.length === 0) return 0;
  for (const step of DELETE_STEPS) await step.run(tx, userIds);
  const gone = await tx
    .delete(users)
    .where(inArray(users.id, [...userIds]))
    .returning({ id: users.id });
  if (reason !== 'expired' && gone.length > 0) {
    const mergedInto = reason === 'asked' ? null : reason.mergedInto;
    await tx
      .insert(deletedUsers)
      .values(gone.map(({ id }) => ({ id, at: new Date(), mergedInto })))
      .onConflictDoNothing();
  }
  return gone.length;
}
