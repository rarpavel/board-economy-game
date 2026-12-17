/** Common preconditions of player actions (engine-draft v9 §3.1, §4). */
import type { SeatId } from '../types/config.ts';
import type { TurnPhase } from '../types/state.ts';
import { need, seat, type DraftState } from './core.ts';

/** The match is playing, the seat is in it and the mini-deck reveal is not in progress (D233). */
export function needSeat(s: DraftState, by: SeatId): SeatId {
  need(s.status === 'playing', 'WRONG_PHASE');
  need(seat(s, by).status === 'active', 'NOT_ELIGIBLE');
  need(!s.roundStart, 'WRONG_PHASE');
  return by;
}

/** Turn phase as the rules see it: a pending card choice blocks the turn (D52). */
export function effectivePhase(s: DraftState): TurnPhase | 'cardChoice' | null {
  if (s.turn === null) return null;
  return s.cardChoice !== null ? 'cardChoice' : s.turn.phase;
}

/** needSeat + no interrupt + it is this seat's turn + one of `phases`. */
export function needTurn(
  s: DraftState,
  by: SeatId,
  phases: readonly TurnPhase[],
): NonNullable<DraftState['turn']> {
  needSeat(s, by);
  need(s.interrupts.length === 0, 'BLOCKED_BY_INTERRUPT');
  const t = s.turn;
  need(t !== null, 'WRONG_PHASE');
  need(t.seat === by, 'NOT_YOUR_TURN');
  const phase = effectivePhase(s);
  need(phase !== 'cardChoice' && phase !== null && phases.includes(phase), 'WRONG_PHASE');
  return t;
}
