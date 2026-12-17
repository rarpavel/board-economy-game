/**
 * Which finished match moves a player's bot ladder (#97 decision 3; spec §12 Р4-К4, D120, D156). Only a solo match
 * with bots counts: exactly one human seat, with an account, and at least one bot seat. A match that ended because
 * no human was left (SYS_NO_HUMANS: the human left) does not count; a bankrupt or surrendered human who reached the
 * results does. «Перша гра» counts like any other solo match.
 */
import type { MatchState } from '@rollisle/engine';
import type { SeatRow } from './db/matches-repo.ts';

export interface LadderOutcome {
  readonly userId: string;
  /** 1-based place of the human in the final ranking. */
  readonly place: number;
  readonly players: number;
}

export function ladderOutcome(
  seats: readonly SeatRow[],
  state: MatchState | null,
): LadderOutcome | null {
  const result = state?.result ?? null;
  if (state === null || state.status !== 'finished' || result === null) return null;
  if (result.reason === 'noHumans') return null;
  const humans = seats.filter((s) => s.botLevel === null);
  const bots = seats.filter((s) => s.botLevel !== null);
  const human = humans[0];
  if (humans.length !== 1 || bots.length === 0 || human === undefined || human.userId === null)
    return null;
  const place = result.ranking.indexOf(human.seat as (typeof result.ranking)[number]) + 1;
  if (place === 0) return null;
  return { userId: human.userId, place, players: result.ranking.length };
}
