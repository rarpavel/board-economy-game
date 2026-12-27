/**
 * Level, XP and the weekly goal on the results screen (UI redesign S6, artboard «Підсумки», texts-v1 §4.72). The room
 * does not send XP: the server's meta worker adds it shortly after the match ends. So the screen reads the progress at
 * once and again a few times; the growth of the running total is the «+N XP» of this match. When the worker counted the
 * match before the first read (a reload into finished results, a slow first answer), only the level shows. Without a
 * token, a database or an answer, nothing shows.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { loadGoals, type GoalView, type GoalsView } from '../net/goals.ts';
import { loadProgressTotal, type ProgressTotal, type ProgressView } from '../net/progress.ts';

export interface RewardsRead {
  readonly progress: ProgressTotal | null;
  readonly goals: GoalsView | null;
}

export type RewardsLoader = () => Promise<RewardsRead>;

export interface MatchRewards {
  readonly progress: ProgressView;
  /** XP the running total grew by since the screen opened; 0 until the meta worker has counted the match. */
  readonly gained: number;
  readonly goal: GoalView | null;
  /** Retention audit r2 L2 (З423): a second goal this match finished, when it finished two; absent otherwise. */
  readonly alsoDone?: GoalView;
  /** Retention audit H4: the level of the first read when it came before the worker counted this match (so a match
   * that climbed two levels names both rewards); absent when the first read already had this match. */
  readonly fromLevel?: number;
}

/** Re-reads after the first one while nothing was gained yet (the meta worker polls every 2 s). */
export const REWARDS_RECHECK_MS: readonly number[] = [3_000, 8_000];

export const loadRewards: RewardsLoader = async () => {
  const token = await TOKENS.get();
  if (token === null) return { progress: null, goals: null };
  const [progress, goals] = await Promise.all([
    loadProgressTotal(ENDPOINT, token),
    loadGoals(ENDPOINT, token),
  ]);
  return { progress, goals };
};

/**
 * The goal this match moved, read against the goals before the meta worker counted it (retention audit H2): one it
 * finished first, else one whose progress grew. Null when nothing moved or there is no earlier read.
 */
export function movedGoal(before: GoalsView | null, after: GoalsView | null): GoalView | null {
  if (before === null || after === null) return null;
  const moved = after.goals.filter((g) => {
    const was = before.goals.find((b) => b.slot === g.slot && b.id === g.id);
    return was !== undefined && (g.progress > was.progress || (g.done && !was.done));
  });
  return moved.find((g) => g.done) ?? moved[0] ?? null;
}

/**
 * Retention audit r2 L2 (З423): every goal this match finished, read against the goals before the meta worker counted
 * it. `movedGoal` picks one row; this names the rest when the match finished two.
 */
export function finishedGoals(before: GoalsView | null, after: GoalsView | null): GoalView[] {
  if (before === null || after === null) return [];
  return after.goals.filter((g) => {
    const was = before.goals.find((b) => b.slot === g.slot && b.id === g.id);
    return was !== undefined && g.done && !was.done;
  });
}

/** Reads only the weekly goals (for the read taken while the match runs). */
export type GoalsBeforeLoader = () => Promise<GoalsView | null>;

const loadGoalsNow: GoalsBeforeLoader = async () => {
  const token = await TOKENS.get();
  return token === null ? null : loadGoals(ENDPOINT, token);
};

/**
 * Scenario audit r2 G6-M1: the results screen opens after the finale, and by then the meta worker (polling every 2 s)
 * has usually counted the match, so its first read already shows the moved goal and there is nothing to compare. The
 * match screen therefore reads the goals once while the match runs; the results compare against that read. Null until
 * it answers, without a token, or for a spectator (`active` false).
 */
export function useGoalsBefore(
  matchId: string,
  active: boolean,
  load: GoalsBeforeLoader = loadGoalsNow,
): GoalsView | null {
  const [before, setBefore] = useState<{
    readonly matchId: string;
    readonly goals: GoalsView;
  } | null>(null);
  const have = before?.matchId === matchId;
  useEffect(() => {
    if (!active || matchId === '' || have) return;
    let cancelled = false;
    load()
      .catch(() => null)
      .then((goals) => {
        if (!cancelled && goals !== null) setBefore({ matchId, goals });
      });
    return () => {
      cancelled = true;
    };
  }, [active, matchId, have, load]);
  return have ? (before?.goals ?? null) : null;
}

/** The goal a match most likely moves, before it is counted: the first unfinished game goal, else the first game goal. */
export function pickGoal(view: GoalsView | null): GoalView | null {
  const game = view?.goals.filter((g) => g.group === 'game') ?? [];
  return game.find((g) => !g.done) ?? game[0] ?? null;
}

export function useMatchRewards(
  enabled: boolean,
  load: RewardsLoader,
  /** The goals read while the match ran (G6-M1); the first read here stands in without it. */
  goalsBefore: GoalsView | null = null,
): MatchRewards | null {
  const [rewards, setRewards] = useState<MatchRewards | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: number | undefined;
    let base: number | null = null;
    let startLevel: number | null = null;
    // The goal picked on the first read stays until a later read shows which goal this match really moved; that one
    // then stays too, so a goal this match finished keeps its row and its check.
    let slot: number | null = null;
    let alsoSlot: number | null = null;
    let first: GoalsView | null = goalsBefore;
    let settled = false;
    const read = async (step: number): Promise<void> => {
      let r: RewardsRead;
      try {
        r = await load();
      } catch {
        r = { progress: null, goals: null };
      }
      if (cancelled) return;
      let gained = 0;
      if (r.progress !== null) {
        base ??= r.progress.xpTotal;
        startLevel ??= r.progress.view.level;
        gained = Math.max(0, r.progress.xpTotal - base);
        // A read from before the weekly reset says nothing about this week's goals: this read stands in.
        if (first !== null && r.goals !== null && first.resetsAt !== r.goals.resetsAt)
          first = r.goals;
        first ??= r.goals;
        const moved = settled ? null : movedGoal(first, r.goals);
        if (moved !== null) {
          slot = moved.slot;
          settled = true;
          alsoSlot = finishedGoals(first, r.goals).find((g) => g.slot !== moved.slot)?.slot ?? null;
        }
        const goal = r.goals?.goals.find((g) => g.slot === slot) ?? pickGoal(r.goals);
        slot ??= goal?.slot ?? null;
        const alsoDone = r.goals?.goals.find((g) => alsoSlot !== null && g.slot === alsoSlot);
        setRewards({
          progress: r.progress.view,
          gained,
          goal,
          ...(alsoDone !== undefined ? { alsoDone } : {}),
          ...(gained > 0 && startLevel !== null ? { fromLevel: startLevel } : {}),
        });
      }
      const wait = REWARDS_RECHECK_MS[step];
      if (gained === 0 && wait !== undefined)
        timer = window.setTimeout(() => void read(step + 1), wait);
    };
    void read(0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, load, goalsBefore]);
  return rewards;
}
