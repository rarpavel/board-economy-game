/**
 * #113 decision 5: applies achievement progress and unlocks. An unlock grants the reward (#112 catalogue,
 * `entitlements` source `achievement`) once; the caller's transaction makes a match count once (the meta job
 * applies it only when it writes the match's results, #111).
 */
import { achievementReward } from '@rollisle/skins';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { entitlements, friendships, userAchievementSets, userAchievements } from '../db/schema.ts';
import { ACHIEVEMENTS, type AchievementStep } from './achievements.ts';
import { fieldCounts, fieldsPlayed } from './field-history.ts';

type Exec = Pick<Db, 'insert' | 'update' | 'select' | 'execute'>;

/** Unlocks `achId` for the user (first time only) and grants its reward; returns true when it unlocked now. */
async function unlock(db: Exec, userId: string, achId: string, now: Date): Promise<boolean> {
  const rows = await db
    .update(userAchievements)
    .set({ unlockedAt: now })
    .where(
      and(
        eq(userAchievements.userId, userId),
        eq(userAchievements.achId, achId),
        isNull(userAchievements.unlockedAt),
      ),
    )
    .returning({ achId: userAchievements.achId });
  if (rows.length === 0) return false;
  const reward = achievementReward(achId);
  if (reward !== undefined) {
    await db
      .insert(entitlements)
      .values({ userId, itemId: reward.id, source: 'achievement', platform: 'server' })
      .onConflictDoNothing({
        target: [entitlements.userId, entitlements.itemId],
        where: sql`${entitlements.status} = 'active'`,
      });
  }
  return true;
}

/** Sets the counter to `count` (never lower) and unlocks at the target; true when it unlocked now. */
export async function setCount(
  db: Exec,
  userId: string,
  achId: string,
  count: number,
  target: number,
  now: Date,
): Promise<boolean> {
  await db
    .insert(userAchievements)
    .values({ userId, achId, count })
    .onConflictDoUpdate({
      target: [userAchievements.userId, userAchievements.achId],
      set: { count: sql`greatest(${userAchievements.count}, excluded.count)` },
    });
  return count >= target ? unlock(db, userId, achId, now) : false;
}

/** Applies one counted seat's steps; returns the achievement ids it unlocked. */
export async function applyAchievementSteps(
  db: Exec,
  userId: string,
  steps: readonly AchievementStep[],
  now: Date,
): Promise<string[]> {
  const unlocked: string[] = [];
  for (const s of steps) {
    let count: number;
    if (s.kind === 'count') {
      const [row] = await db
        .insert(userAchievements)
        .values({ userId, achId: s.id, count: s.add })
        .onConflictDoUpdate({
          target: [userAchievements.userId, userAchievements.achId],
          set: { count: sql`${userAchievements.count} + ${s.add}` },
        })
        .returning({ count: userAchievements.count });
      count = row?.count ?? 0;
    } else {
      await db
        .insert(userAchievementSets)
        .values(s.keys.map((key) => ({ userId, achId: s.id, key, value: 1 })))
        .onConflictDoUpdate({
          target: [userAchievementSets.userId, userAchievementSets.achId, userAchievementSets.key],
          set: {
            value:
              s.kind === 'perKey'
                ? sql`${userAchievementSets.value} + 1`
                : sql`${userAchievementSets.value}`,
          },
        });
      const [agg] = await db
        .select({
          n:
            s.kind === 'set'
              ? sql<number>`count(*)::int`
              : sql<number>`coalesce(max(${userAchievementSets.value}), 0)::int`,
        })
        .from(userAchievementSets)
        .where(and(eq(userAchievementSets.userId, userId), eq(userAchievementSets.achId, s.id)));
      count = agg?.n ?? 0;
    }
    if (await setCount(db, userId, s.id, count, s.target, now)) unlocked.push(s.id);
  }
  return unlocked;
}

const S05 = ACHIEVEMENTS.find((a) => a.id === 'S05');

/** S05 «Коло друзів»: evaluated when a friendship is added, from the current number of friends (no match needed). */
export async function onFriendsChanged(db: Exec, userId: string, now: Date): Promise<boolean> {
  if (S05 === undefined) return false;
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(friendships)
    .where(sql`${friendships.userLo} = ${userId} or ${friendships.userHi} = ${userId}`);
  return setCount(db, userId, 'S05', r?.n ?? 0, S05.target, now);
}

export interface AchievementView {
  readonly id: string;
  readonly count: number;
  readonly target: number;
  readonly unlockedAt: string | null;
  /** З910: the fields still missing (skin ids), for the locked «every field» ones. */
  readonly left?: readonly string[];
}

/** Decision 7: all 30 and the fields (З910) with progress and unlock date (not hidden). */
export async function achievementsOf(db: Exec, userId: string): Promise<AchievementView[]> {
  const rows = await db.select().from(userAchievements).where(eq(userAchievements.userId, userId));
  const byId = new Map(rows.map((r) => [r.achId, r]));
  const fields = fieldCounts(await fieldsPlayed(db, userId));
  return [...ACHIEVEMENTS, ...fields].map((a) => {
    const r = byId.get(a.id);
    return {
      id: a.id,
      count: Math.min(r?.count ?? 0, a.target),
      target: a.target,
      unlockedAt: r?.unlockedAt?.toISOString() ?? null,
      ...('left' in a && r?.unlockedAt == null ? { left: a.left } : {}),
    };
  });
}

/** Ids a client of before З960 knows: it shows every id it is sent and breaks its profile on one without a text. */
const FIRST_FIELDS: ReadonlySet<string> = new Set([
  'F01',
  'F02',
  'F03',
  'F04',
  'F05',
  'F91',
  'F92',
]);

/**
 * The answer of `GET /api/profile/achievements`. `more` holds the ids added since (З960): older clients do not read it,
 * later ones leave out an id they have no text for. A field added later needs nothing here.
 */
export async function achievementsAnswer(
  db: Exec,
  userId: string,
): Promise<{ achievements: AchievementView[]; more: AchievementView[] }> {
  const all = await achievementsOf(db, userId);
  const first = (a: AchievementView): boolean => !a.id.startsWith('F') || FIRST_FIELDS.has(a.id);
  return { achievements: all.filter(first), more: all.filter((a) => !first(a)) };
}

/**
 * After a merge (#109 registry): set-type counters follow their (merged) keys and S05 the merged friends; an
 * achievement whose counter reached the target unlocks and grants its reward.
 */
export async function reconcileAchievements(db: Exec, userId: string, now: Date): Promise<void> {
  for (const a of ACHIEVEMENTS) {
    if (a.kind === 'count') continue;
    const [agg] = await db
      .select({
        n:
          a.kind === 'set'
            ? sql<number>`count(*)::int`
            : sql<number>`coalesce(max(${userAchievementSets.value}), 0)::int`,
      })
      .from(userAchievementSets)
      .where(and(eq(userAchievementSets.userId, userId), eq(userAchievementSets.achId, a.id)));
    if ((agg?.n ?? 0) > 0) await setCount(db, userId, a.id, agg?.n ?? 0, a.target, now);
  }
  const rows = await db
    .select({ achId: userAchievements.achId, count: userAchievements.count })
    .from(userAchievements)
    .where(and(eq(userAchievements.userId, userId), isNull(userAchievements.unlockedAt)));
  for (const r of rows) {
    const a = ACHIEVEMENTS.find((x) => x.id === r.achId);
    if (a !== undefined && r.count >= a.target) await unlock(db, userId, a.id, now);
  }
  await onFriendsChanged(db, userId, now);
}
