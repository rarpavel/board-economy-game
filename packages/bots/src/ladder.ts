/**
 * Bot ladder (spec §12 Р4-К4, D120, D156; issue #97). After a solo match with bots that the human finished (reached
 * the results), a win moves the level one step up and two losses in a row one step down. Pure: the server reads and
 * writes the state in the transaction that records the match end; the engine knows nothing of it.
 */
import type { BotLevel } from './types.ts';

const ORDER: readonly BotLevel[] = ['easy', 'intermediate', 'medium', 'expert'];
/** Losses in a row that move the level one step down. */
export const LADDER_LOSSES_DOWN = 2;

export interface LadderState {
  readonly level: BotLevel;
  /** Losses in a row since the last win or step. */
  readonly lossStreak: number;
}

export const LADDER_START: LadderState = { level: 'easy', lossStreak: 0 };

/**
 * State after one counted match: `place` is the human's final place, 1-based, of `players`. Place 1 → one step up
 * (capped at expert, spec §25 З900), streak 0; any other place → streak + 1, and at 2 → one step down (floor easy), streak 0. A
 * place outside 1…players is not a result and leaves the state as it is.
 */
export function nextLadder(state: LadderState, place: number, players: number): LadderState {
  if (!Number.isInteger(place) || !Number.isInteger(players) || place < 1 || place > players)
    return state;
  const i = ORDER.indexOf(state.level);
  if (place === 1)
    return { level: ORDER[Math.min(i + 1, ORDER.length - 1)] ?? 'expert', lossStreak: 0 };
  const streak = state.lossStreak + 1;
  if (streak < LADDER_LOSSES_DOWN) return { level: state.level, lossStreak: streak };
  return { level: ORDER[Math.max(i - 1, 0)] ?? 'easy', lossStreak: 0 };
}

/** Level the bots of the player's solo matches get: the lock from Settings, else the earned level. */
export function effectiveBotLevel(level: BotLevel, lock: BotLevel | null): BotLevel {
  return lock ?? level;
}
