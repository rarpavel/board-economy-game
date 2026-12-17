/**
 * What the grey board draws, derived from the projected state only (public information, §7). Pure, so it is
 * unit-tested without WebGL.
 */
import type { ServerMessage } from '@rollisle/protocol';

export type State = Extract<ServerMessage, { type: 'state' }>['state'];
export type Config = Extract<ServerMessage, { type: 'welcome' }>['config'];
type CellDef = Config['board'][number];

/** Player color number 1–5 of a seat (design tokens `player-N`). Seats are 0-based. */
export function playerOfSeat(seat: number): number {
  return seat + 1;
}

/** Color token of a cell's border: its group, infrastructure, or none for corners and events. */
export function cellColorToken(def: CellDef): string | null {
  if (def.kind === 'property') return `group-${def.group.toLowerCase()}`;
  if (def.kind === 'infra') return 'infra';
  return null;
}

export interface CellView {
  readonly index: number;
  readonly colorToken: string | null;
  readonly corner: boolean;
  /** Owner's player number 1–5, or null. */
  readonly owner: number | null;
  readonly level: 0 | 1 | 2 | 3;
  readonly mortgaged: boolean;
  /** Player numbers of active tokens standing here, in seat order. */
  readonly tokens: readonly number[];
}

const CORNERS = new Set(['start', 'jail', 'fair', 'goToJail']);

export function boardModel(state: State, config: Config): CellView[] {
  return state.cells.map((cell, i) => {
    const def = config.board[i];
    return {
      index: i,
      colorToken: def === undefined ? null : cellColorToken(def),
      corner: def !== undefined && CORNERS.has(def.kind),
      owner: cell.owner === null ? null : playerOfSeat(cell.owner),
      level: cell.level,
      mortgaged: cell.mortgage !== null,
      tokens: state.seats
        .filter((s) => s.status === 'active' && s.position === i)
        .map((s) => playerOfSeat(s.seat)),
    };
  });
}

/** Tokens that moved since the previous state: the client animates these, the server never waits (Z23). */
export function moves(
  prev: State | null,
  next: State,
): { readonly player: number; readonly from: number; readonly to: number }[] {
  if (prev === null) return [];
  return next.seats.flatMap((s) => {
    const before = prev.seats.find((p) => p.seat === s.seat);
    if (before === undefined || before.position === s.position || s.status !== 'active') return [];
    return [{ player: playerOfSeat(s.seat), from: before.position, to: s.position }];
  });
}

/** Token cells of active players, by player number: what the board shows when the queue is idle. */
export function tokenPositions(state: State): Map<number, number> {
  return new Map(
    state.seats.filter((s) => s.status === 'active').map((s) => [playerOfSeat(s.seat), s.position]),
  );
}

/** Cell of «Затримка» (the token goes there directly on JAILED). */
export function jailCell(config: Config): number {
  return config.board.findIndex((c) => c.kind === 'jail');
}
