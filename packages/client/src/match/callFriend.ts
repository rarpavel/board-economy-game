/**
 * «Покликати друга» (spec §12, D19; issue 99 decision 4): which bot seats this player can hand to a friend now. Mirrors
 * the room's `canCallFriend` (server match-room.ts): a seat the room plays as a bot (not a substitute of a person who
 * dropped, #67), still in the game, while the match clock is under half of the limit, never in «Перша гра». The room
 * checks again on create.
 */
import type { State } from '../board/model.ts';
import type { SeatPresence } from './presence.ts';

/**
 * D19 ✎ (З35, D295): the link works while the match clock is under half of the limit (10:00 of 20); mirrors the server's
 * `callFriendWindowOpen`. Before it closes the menu offers «Покликати друга», after it «Реванш разом».
 */
export function callFriendWindowOpen(state: State, clockMs: number): boolean {
  return clockMs * 2 < state.settings.matchLimitMin * 60_000;
}

export function callableSeats(
  state: State,
  presence: ReadonlyMap<number, SeatPresence>,
  you: number | null,
  firstGame: boolean,
  clockMs: number,
): ReadonlySet<number> {
  if (you === null || firstGame) return new Set();
  if (state.status !== 'playing' && state.status !== 'rolePick') return new Set();
  if (!callFriendWindowOpen(state, clockMs)) return new Set();
  return new Set(
    state.seats
      .filter((s) => s.status === 'active' && presence.get(s.seat)?.control === 'bot')
      .map((s) => s.seat),
  );
}

/**
 * «Реванш разом» (D19): from half of the match clock, and on the results, the link seats a friend in this match's rematch. Mirrors
 * the room's check (server match-room.ts): a person of the match, not «Перша гра», a bot seat left at the table. The
 * server checks again (409 when no seat is left for a guest).
 */
export function rematchTogetherOpen(
  state: State,
  presence: ReadonlyMap<number, SeatPresence>,
  you: number | null,
  firstGame: boolean,
  clockMs: number,
): boolean {
  if (you === null || firstGame) return false;
  const after =
    state.status === 'finished' ||
    (state.status === 'playing' && !callFriendWindowOpen(state, clockMs));
  return after && state.seats.some((s) => presence.get(s.seat)?.control === 'bot');
}
