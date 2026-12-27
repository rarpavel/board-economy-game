/**
 * #114 weekly goals on Postgres: a week's goals are chosen on the player's first read of the week (decision 3) and
 * stored, so the choice never changes once seen. A match moves only goals already chosen: a week the player never
 * looked at has none (the hub reads them on load, #116). Progress moves inside the meta job's transaction, and a goal
 * completes once (the update only touches goals not done yet, so two jobs of one player cannot both complete it).
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { effectiveTimeZone, nextLocalMonday } from '../accounts/time-zone.ts';
import type { Db } from '../db/client.ts';
import { userWeeklyGoals, users } from '../db/schema.ts';
import {
  GOAL_XP,
  goalDef,
  pickGoals,
  previousWeek,
  replacementGoal,
  SLOT_GROUPS,
  type GoalGroup,
  type GoalInput,
} from './goals.ts';
import { weekKey } from './time.ts';

type Exec = Pick<Db, 'insert' | 'update' | 'select' | 'execute' | 'delete'>;

const DEV_KEY = 'rollisle-goals-dev';
let warned = false;

/**
 * `GOALS_KEY` seeds the choice (decision 3). Rotate it only between weeks: a new key changes goals not chosen yet.
 * Without it the choice is still deterministic, only predictable, which costs nothing but surprise.
 */
export function goalsKey(env: NodeJS.ProcessEnv = process.env): string {
  const key = env['GOALS_KEY'];
  if (key !== undefined && key !== '') return key;
  if (env['NODE_ENV'] === 'production' && !warned) {
    warned = true;
    console.warn('GOALS_KEY is not set: weekly goals use the development key');
  }
  return DEV_KEY;
}

/** The user's time zone at `at` (a pending change counts from its Monday, #109). */
export async function zoneOf(db: Pick<Db, 'select'>, userId: string, at: Date): Promise<string> {
  const [u] = await db
    .select({
      timeZone: users.timeZone,
      timeZoneNext: users.timeZoneNext,
      timeZoneNextAt: users.timeZoneNextAt,
    })
    .from(users)
    .where(eq(users.id, userId));
  return u === undefined ? 'UTC' : effectiveTimeZone(u, at);
}

type Row = typeof userWeeklyGoals.$inferSelect;

async function weekRows(db: Exec, userId: string, week: string): Promise<Row[]> {
  return (
    await db
      .select()
      .from(userWeeklyGoals)
      .where(and(eq(userWeeklyGoals.userId, userId), eq(userWeeklyGoals.weekKey, week)))
  ).sort((a, b) => a.slot - b.slot);
}

/** Ids given in a week, including a replaced one (M11: no repeat of last week). */
const idsOf = (rows: readonly Row[]): string[] =>
  rows.flatMap((r) => (r.replacedFrom === null ? [r.goalId] : [r.goalId, r.replacedFrom]));

/** The week's 3 goals, chosen and stored on the first read. */
export async function ensureWeek(
  db: Exec,
  userId: string,
  week: string,
  key: string = goalsKey(),
): Promise<Row[]> {
  const rows = await weekRows(db, userId, week);
  if (rows.length === SLOT_GROUPS.length) return rows;
  const last = idsOf(await weekRows(db, userId, previousWeek(week)));
  const ids = pickGoals(key, userId, week, last);
  await db
    .insert(userWeeklyGoals)
    .values(
      ids.map((goalId, slot) => ({
        userId,
        weekKey: week,
        slot,
        goalId,
        target: goalDef(goalId)?.target ?? 1,
      })),
    )
    .onConflictDoNothing();
  return weekRows(db, userId, week);
}

/**
 * Moves the chosen goals of the week of `finishedAt` (the player's zone, D184) by one counted match. Returns the XP
 * of the goals it completed (60 each, no multiplier).
 */
export async function applyGoals(
  db: Exec,
  userId: string,
  input: GoalInput,
  finishedAt: Date,
): Promise<{ readonly xp: number; readonly done: readonly string[] }> {
  const week = weekKey(finishedAt, await zoneOf(db, userId, finishedAt));
  const done: string[] = [];
  for (const row of await weekRows(db, userId, week)) {
    if (row.doneAt !== null) continue;
    const def = goalDef(row.goalId);
    if (def === undefined) continue;
    const gain = def.gain(input);
    const where = and(
      eq(userWeeklyGoals.userId, userId),
      eq(userWeeklyGoals.weekKey, week),
      eq(userWeeklyGoals.slot, row.slot),
      // A replacement committed since the read must not receive the old goal's gain.
      eq(userWeeklyGoals.goalId, row.goalId),
      sql`${userWeeklyGoals.doneAt} is null`,
    );
    let updated: { doneAt: Date | null }[];
    if ('add' in gain) {
      if (gain.add <= 0) continue;
      updated = await db
        .update(userWeeklyGoals)
        .set({
          progress: sql`least(${userWeeklyGoals.target}, ${userWeeklyGoals.progress} + ${gain.add})`,
          doneAt: sql`case when ${userWeeklyGoals.progress} + ${gain.add} >= ${userWeeklyGoals.target} then ${finishedAt.toISOString()}::timestamptz end`,
        })
        .where(where)
        .returning({ doneAt: userWeeklyGoals.doneAt });
    } else {
      if (gain.keys.length === 0) continue;
      const merged = sql`array(select distinct k from unnest(${userWeeklyGoals.keys} || ${sql.param(gain.keys)}::text[]) k order by k)`;
      updated = await db
        .update(userWeeklyGoals)
        .set({
          keys: merged,
          progress: sql`least(${userWeeklyGoals.target}, cardinality(${merged}))`,
          doneAt: sql`case when cardinality(${merged}) >= ${userWeeklyGoals.target} then ${finishedAt.toISOString()}::timestamptz end`,
        })
        .where(where)
        .returning({ doneAt: userWeeklyGoals.doneAt });
    }
    if (updated[0]?.doneAt != null) done.push(row.goalId);
  }
  return { xp: done.length * GOAL_XP, done };
}

export interface GoalView {
  readonly slot: number;
  readonly id: string;
  readonly group: GoalGroup;
  readonly target: number;
  readonly progress: number;
  readonly done: boolean;
}

export interface GoalsView {
  readonly week: string;
  readonly goals: readonly GoalView[];
  /** One open goal, «Разом» included (З148), can still be replaced this week (M11). */
  readonly canReplace: boolean;
  /** Next Monday 00:00 in the player's zone. */
  readonly resetsAt: string;
  /** XP a completed goal adds (clarity r4 M18, spec §25 З444): the reward shown beside each open goal. */
  readonly goalXp: number;
}

/** `GET /api/goals` (decision 6). */
export async function goalsOf(
  db: Exec,
  userId: string,
  now: Date,
  key: string = goalsKey(),
): Promise<GoalsView> {
  const zone = await zoneOf(db, userId, now);
  const week = weekKey(now, zone);
  const rows = await ensureWeek(db, userId, week, key);
  return {
    week,
    goals: rows.map((r) => ({
      slot: r.slot,
      id: r.goalId,
      // Retention audit r1 M7 (З148): a replaced «Разом» slot holds a «Гра» goal; the goal says its group.
      group: goalDef(r.goalId)?.group ?? SLOT_GROUPS[r.slot] ?? 'game',
      target: r.target,
      progress: r.progress,
      done: r.doneAt !== null,
    })),
    canReplace: rows.every((r) => r.replacedFrom === null),
    resetsAt: nextLocalMonday(now, zone).toISOString(),
    goalXp: GOAL_XP,
  };
}

export type ReplaceResult = 'ok' | 'used' | 'notGame' | 'done' | 'none';

/**
 * `POST /api/goals/replace { slot }`: once a week, a goal not done yet (M11, decision 3), always for a «Гра» goal.
 * Retention audit r1 M7 (З148): the «Разом» goal can be replaced too, so a player without friends is not left with a
 * goal they cannot reach.
 */
export async function replaceGoal(
  db: Db,
  userId: string,
  slot: number,
  now: Date,
  key: string = goalsKey(),
): Promise<ReplaceResult> {
  if (SLOT_GROUPS[slot] === undefined) return 'notGame';
  const zone = await zoneOf(db, userId, now);
  const week = weekKey(now, zone);
  await ensureWeek(db, userId, week, key);
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(userWeeklyGoals)
      .where(and(eq(userWeeklyGoals.userId, userId), eq(userWeeklyGoals.weekKey, week)))
      .for('update');
    if (rows.some((r) => r.replacedFrom !== null)) return 'used';
    const row = rows.find((r) => r.slot === slot);
    if (row === undefined) return 'none';
    if (row.doneAt !== null) return 'done';
    const last = idsOf(await weekRows(tx, userId, previousWeek(week)));
    const next = replacementGoal(key, userId, week, [...idsOf(rows), ...last]);
    if (next === null) return 'none';
    await tx
      .update(userWeeklyGoals)
      .set({
        goalId: next,
        target: goalDef(next)?.target ?? 1,
        progress: 0,
        keys: [],
        replacedFrom: row.goalId,
      })
      .where(
        and(
          eq(userWeeklyGoals.userId, userId),
          eq(userWeeklyGoals.weekKey, week),
          eq(userWeeklyGoals.slot, slot),
        ),
      );
    return 'ok';
  });
}

/** Merge (#109, M16): the account keeps its goals; the guest's go with the guest. */
export async function dropGoals(db: Exec, userIds: readonly string[]): Promise<void> {
  if (userIds.length === 0) return;
  await db.delete(userWeeklyGoals).where(inArray(userWeeklyGoals.userId, [...userIds]));
}
