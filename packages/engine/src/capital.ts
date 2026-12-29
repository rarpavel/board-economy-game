/** A seat's capital as the match end ranks it (spec §10, glossary 18), for readers of a state outside the reducer. */
import { capital, type DraftState } from './rules/core.ts';
import type { Money, SeatId } from './types/config.ts';
import type { MatchState } from './types/state.ts';

export function capitalOf(state: MatchState, seat: SeatId): Money {
  // `capital` only reads; the draft type is the reducer's mutable view of the same shape.
  return capital(state as unknown as DraftState, seat);
}
