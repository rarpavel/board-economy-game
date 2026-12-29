/**
 * Merging a guest into an existing account (#109 decisions 3–4, D165, D176, M16): when a guest signs in with a login
 * that already has an account, the account stays and absorbs the guest. One registry of per-user steps, run in one
 * transaction with the deletion of the guest (`deleteUsersIn`, which mirrors it). Every module that stores per-user
 * data adds its merge step here with a test, next to its delete step (friends #110, goals and achievements
 * #112–#114, entitlements #119).
 */
import { eq, inArray, sql } from 'drizzle-orm';
import { consentOf, deleteEventsOf, moveEvents } from '../analytics/analytics.ts';
import type { Db } from '../db/client.ts';
import {
  blocks,
  entitlements,
  friendRequests,
  friendships,
  invites,
  matchResults,
  matchSeats,
  moderationLog,
  pushLog,
  pushPrefs,
  pushSubscriptions,
  reports,
  skinTrials,
  skinWants,
  userAchievementSets,
  userAchievements,
  userLedger,
  userProgress,
  users,
} from '../db/schema.ts';
import { levelOf } from '../meta/levels.ts';
import { dropGoals } from '../meta/goals-store.ts';
import { reconcileAchievements } from '../meta/achievements-store.ts';
import { grantLevelRewards } from '../shop/rewards.ts';
import { MAX_SUBSCRIPTIONS } from '../push/http.ts';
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
      // #112: a level reached through the guest's XP brings its rewards.
      await grantLevelRewards(tx, to.id, level);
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
    // #110 decision 10: friendships and blocks are the union (a block wins over a friendship); requests follow the
    // guest's id, so declines keep their 14 days. Anything between the guest and the account itself is dropped.
    // Pairs are ordered by bytes (collate "C"), as `pair` in friends.ts and the friendships_order check.
    name: 'friends',
    run: async (tx, from, to) => {
      await tx.execute(sql`
        insert into ${friendships} (user_lo, user_hi, since)
        select least(other collate "C", ${to.id} collate "C"),
               greatest(other collate "C", ${to.id} collate "C"), since from (
          select case when user_lo = ${from} then user_hi else user_lo end as other, since
          from ${friendships} where user_lo = ${from} or user_hi = ${from}
        ) f where other <> ${to.id}
        on conflict do nothing`);
      await tx.execute(sql`
        insert into ${blocks} (blocker, blocked, created_at, alias_scope)
        select case when blocker = ${from} then ${to.id} else blocker end,
               case when blocked = ${from} then ${to.id} else blocked end, created_at, alias_scope
        from ${blocks} where (blocker = ${from} or blocked = ${from})
          and not (blocker = ${to.id} or blocked = ${to.id})
        on conflict do nothing`);
      await tx.execute(sql`
        delete from ${friendships} f using ${blocks} b
        where (f.user_lo = ${to.id} or f.user_hi = ${to.id})
          and ((b.blocker = f.user_lo and b.blocked = f.user_hi) or (b.blocker = f.user_hi and b.blocked = f.user_lo))`);
      // An open request of the guest that the account also has open to the same person: the account's stays.
      await tx.execute(sql`
        delete from ${friendRequests} g using ${friendRequests} a
        where g.decided_at is null and a.decided_at is null
          and ((g.from_user = ${from} and a.from_user = ${to.id} and g.to_user = a.to_user)
            or (g.to_user = ${from} and a.to_user = ${to.id} and g.from_user = a.from_user))`);
      await tx.execute(sql`
        delete from ${friendRequests}
        where (from_user = ${from} and to_user = ${to.id}) or (from_user = ${to.id} and to_user = ${from})`);
      await tx
        .update(friendRequests)
        .set({ fromUser: to.id })
        .where(eq(friendRequests.fromUser, from));
      await tx.update(friendRequests).set({ toUser: to.id }).where(eq(friendRequests.toUser, from));
      // After the move: no open request may cross a block or a friendship of the account, and of two open requests
      // between the account and one person (guest→X, X→account) the older one stays.
      await tx.execute(sql`
        update ${friendRequests} r set decided_at = now(), result = 'cancelled'
        where r.decided_at is null and (r.from_user = ${to.id} or r.to_user = ${to.id})
          and (exists (select 1 from ${blocks} b
                 where (b.blocker = r.from_user and b.blocked = r.to_user)
                    or (b.blocker = r.to_user and b.blocked = r.from_user))
            or exists (select 1 from ${friendships} f
                 where f.user_lo = least(r.from_user collate "C", r.to_user collate "C")
                   and f.user_hi = greatest(r.from_user collate "C", r.to_user collate "C"))
            or exists (select 1 from ${friendRequests} o
                 where o.decided_at is null and o.from_user = r.to_user and o.to_user = r.from_user
                   and (o.created_at, o.id) < (r.created_at, r.id)))`);
      // Reports by and about the guest stay with the person (moderation can still reach the account).
      await tx.update(reports).set({ reporter: to.id }).where(eq(reports.reporter, from));
      await tx.update(reports).set({ targetUser: to.id }).where(eq(reports.targetUser, from));
      // D313: moderation decisions about the guest stay on the person's record.
      await tx
        .update(moderationLog)
        .set({ targetUser: to.id })
        .where(eq(moderationLog.targetUser, from));
    },
  },
  {
    // #99: open invites of the guest keep working for the account (the same person still sits in that room).
    name: 'invites',
    run: async (tx, from, to) => {
      await tx.update(invites).set({ createdBy: to.id }).where(eq(invites.createdBy, from));
      // #110 decision 7: a friend's room invite to the guest now waits in the account's inbox.
      await tx.update(invites).set({ toUser: to.id }).where(eq(invites.toUser, from));
    },
  },
  {
    // #113 decision 6 (D176): counters take the max, unlocks the earliest date, sets the union, S08 per-friend counts
    // the max per friend (after the friends step moved the guest's friendships). Then counters that reached their
    // target unlock (rewards granted).
    name: 'achievements',
    run: async (tx, from, to) => {
      await tx.execute(sql`
        insert into ${userAchievements} (user_id, ach_id, count, unlocked_at)
        select ${to.id}, ach_id, count, unlocked_at from ${userAchievements} where user_id = ${from}
        on conflict (user_id, ach_id) do update set
          count = greatest(${userAchievements}.count, excluded.count),
          unlocked_at = least(${userAchievements}.unlocked_at, excluded.unlocked_at)`);
      await tx.execute(sql`
        insert into ${userAchievementSets} (user_id, ach_id, key, value)
        select ${to.id}, ach_id, key, value from ${userAchievementSets}
        where user_id = ${from} and key <> ${to.id}
        on conflict (user_id, ach_id, key) do update set
          value = greatest(${userAchievementSets}.value, excluded.value)`);
      // Other players' S08 counts with the guest now belong to the account.
      await tx.execute(sql`
        insert into ${userAchievementSets} (user_id, ach_id, key, value)
        select user_id, ach_id, ${to.id}, value from ${userAchievementSets}
        where key = ${from} and user_id <> ${to.id}
        on conflict (user_id, ach_id, key) do update set
          value = greatest(${userAchievementSets}.value, excluded.value)`);
      await tx.execute(sql`delete from ${userAchievementSets} where key = ${from}`);
      await reconcileAchievements(tx, to.id, new Date());
    },
  },
  {
    // #114 decision 5 (M16): the account keeps its weekly goals; the guest's goal XP is already in its XP total.
    name: 'weeklyGoals',
    run: async (tx, from) => {
      await dropGoals(tx, [from]);
    },
  },
  {
    // #119 decision 8: entitlements union by item (a guest has no purchases, D165), wants union, today's trials the
    // higher count. Moved rows keep their id, source and transaction; the guest's leftovers go with the guest.
    name: 'shop',
    run: async (tx, from, to) => {
      await tx.execute(sql`
        update ${entitlements} e set user_id = ${to.id}
        where e.user_id = ${from} and e.status = 'active'
          and not exists (select 1 from ${entitlements} a
            where a.user_id = ${to.id} and a.item_id = e.item_id and a.status = 'active')`);
      await tx.execute(sql`
        insert into ${skinWants} (user_id, item_id, created_at)
        select ${to.id}, item_id, created_at from ${skinWants} where user_id = ${from}
        on conflict do nothing`);
      await tx.execute(sql`
        insert into ${skinTrials} (user_id, item_id, day, count)
        select ${to.id}, item_id, day, count from ${skinTrials} where user_id = ${from}
        on conflict (user_id, item_id, day) do update
          set count = greatest(${skinTrials}.count, excluded.count)`);
    },
  },
  {
    // #120: the guest's browsers now get the account's pushes. A switch is on only if both had it on (consent: what
    // the guest turned off stays off), the newest 10 browsers stay, and the guest's pushes today count for the account.
    name: 'push',
    run: async (tx, from, to) => {
      const moved = await tx
        .update(pushSubscriptions)
        .set({ userId: to.id })
        .where(eq(pushSubscriptions.userId, from))
        .returning({ id: pushSubscriptions.id });
      await tx.update(pushLog).set({ userId: to.id }).where(eq(pushLog.userId, from));
      if (moved.length === 0) return;
      await tx.execute(sql`
        insert into ${pushPrefs} (user_id, friends, weekly, your_turn)
        select ${to.id}, friends, weekly, your_turn from ${pushPrefs} where user_id = ${from}
        on conflict (user_id) do update set
          friends = ${pushPrefs}.friends and excluded.friends,
          weekly = ${pushPrefs}.weekly and excluded.weekly,
          your_turn = ${pushPrefs}.your_turn and excluded.your_turn`);
      await tx.execute(sql`
        delete from ${pushSubscriptions} where id in (
          select id from ${pushSubscriptions} where user_id = ${to.id}
          order by created_at desc, id desc offset ${MAX_SUBSCRIPTIONS})`);
    },
  },
  {
    // D766: before the guest is deleted, or its events would go with it.
    name: 'analytics',
    run: (tx, from, to) => moveEvents(tx, from, to.id),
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
          showOnline: users.showOnline,
          showcaseOfferAt: users.showcaseOfferAt,
          locale: users.locale,
          nickLockedUntil: users.nickLockedUntil,
          suspendedUntil: users.suspendedUntil,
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
          // #110: the stricter «show online» wins, and a minor's status stays off (D191).
          showOnline: sql`${users.showOnline} and ${guest.showOnline} and not coalesce(greatest(${users.minorUntil}, ${guest.minorUntil}::timestamptz) > now(), false)`,
          // #119: the weekly showcase offer counts per person.
          showcaseOfferAt:
            guest.showcaseOfferAt === null
              ? sql`${users.showcaseOfferAt}`
              : sql`greatest(${users.showcaseOfferAt}, ${guest.showcaseOfferAt}::timestamptz)`,
          guestMerges: sql`${users.guestMerges} + 1`,
          // D313: a nick lock or a suspension of the guest holds on the account until it ends.
          nickLockedUntil:
            guest.nickLockedUntil === null
              ? sql`${users.nickLockedUntil}`
              : sql`greatest(${users.nickLockedUntil}, ${guest.nickLockedUntil}::timestamptz)`,
          suspendedUntil:
            guest.suspendedUntil === null
              ? sql`${users.suspendedUntil}`
              : sql`greatest(${users.suspendedUntil}, ${guest.suspendedUntil}::timestamptz)`,
          // #118: the account keeps its language; one it never set comes from the guest.
          locale: sql`coalesce(${users.locale}, ${guest.locale})`,
          firstGameAt:
            guest.firstGameAt === null
              ? sql`${users.firstGameAt}`
              : sql`coalesce(least(${users.firstGameAt}, ${guest.firstGameAt}), ${guest.firstGameAt})`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, to.id));
    },
  },
  {
    // З825: after the stricter age above: an account that is now 13–17 (or has statistics off) keeps no events.
    name: 'statisticsOff',
    run: async (tx, _from, to) => {
      if (!(await consentOf(tx, to.id, new Date()))) await deleteEventsOf(tx, [to.id]);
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
    await deleteUsersIn(tx, [fromId], { mergedInto: toId });
    return 'merged';
  });
}
