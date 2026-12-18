/**
 * «Покликати друга» (spec §12, D19; issue 99 decision 4): which bot seats this player can hand to a friend now. Mirrors
 * the room's `canCallFriend` (server match-room.ts): a seat the room plays as a bot (not a substitute of a person who
 * dropped, #67), still in the game, up to the end of round 3, never in «Перша гра». The room checks again on create.
 */
import type { State } from '../board/model.ts';
import type { SeatPresence } from './presence.ts';

/** D19: the link works until the end of round 3 (server `CALL_FRIEND_LAST_ROUND`). */
export const CALL_FRIEND_LAST_ROUND = 3;

export function callableSeats(
  state: State,
  presence: ReadonlyMap<number, SeatPresence>,
  you: number | null,
  firstGame: boolean,
): ReadonlySet<number> {
  if (you === null || firstGame) return new Set();
  if (state.status !== 'playing' && state.status !== 'rolePick') return new Set();
  if (state.round > CALL_FRIEND_LAST_ROUND) return new Set();
  return new Set(
    state.seats
      .filter((s) => s.status === 'active' && presence.get(s.seat)?.control === 'bot')
      .map((s) => s.seat),
  );
}
