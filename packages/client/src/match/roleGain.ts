/**
 * What a seat's role just earned or saved it (spec §9, D9: a toast each time the role works; texts-v1 §9.2
 * «{role.name}: +{amount}»). Worked out from the event and the room's state
 * with the client's mirrors of the engine's arithmetic; anything that cannot be told exactly gives no toast.
 */
import type { GameEvent } from '../events/eventQueue.ts';
import type { Config, State } from '../board/model.ts';
import { mortgageValue } from './manage.ts';
import { cellRent } from './why.ts';

type Seat = State['seats'][number]['seat'];
type RoleId = NonNullable<State['seats'][number]['role']>;

export interface RoleGain {
  readonly seat: Seat;
  readonly role: RoleId;
  /** Money the role added to what the seat got. */
  readonly amount: number;
}

const roleOf = (state: State, seat: number | null): RoleId | null =>
  state.seats.find((s) => s.seat === seat)?.role ?? null;

/** The same state with the seat playing no role: the difference is the role's share. */
function withoutRole(state: State, seat: number): State {
  return { ...state, seats: state.seats.map((s) => (s.seat === seat ? { ...s, role: null } : s)) };
}

const gain = (seat: Seat, role: RoleId, amount: number): RoleGain | null =>
  amount > 0 ? { seat, role, amount } : null;

/**
 * `state` is the room's state after the event. Covered: the traveler's start bonus, the logist's infrastructure
 * rent, the financier's bigger mortgage. The builder's discount is a line of the basket (`ui.build.role`), the
 * auctioneer's price is on the auction card and in its «Продано» toast, and the negotiator's role moves no money.
 */
export function roleGain(e: GameEvent, state: State, config: Config): RoleGain | null {
  if (e.type === 'MONEY' && e.payload.to !== null) {
    const { from, to, amount, cause } = e.payload;
    const role = roleOf(state, to);
    const traveler = config.roles.traveler;
    if (cause === 'passStart' && role === 'traveler' && traveler.id === 'traveler')
      return gain(to, role, Math.min(amount, traveler.passStartExtra));
    if (cause === 'rent' && role === 'logist' && from !== null) {
      // The payer stands on the cell it pays for; a partial payment (a debt) is not told apart, so no toast.
      const cell = state.seats.find((s) => s.seat === from)?.position;
      if (cell === undefined || config.board[cell]?.kind !== 'infra') return null;
      if (state.cells[cell]?.owner !== to) return null;
      const rent = cellRent(state, config, cell);
      return amount === rent
        ? gain(to, role, rent - cellRent(withoutRole(state, to), config, cell))
        : null;
    }
    return null;
  }
  if (e.type === 'MORTGAGED' && roleOf(state, e.payload.seat) === 'financier') {
    const { seat, cell } = e.payload;
    const extra =
      mortgageValue(state, config, seat, cell) -
      mortgageValue(withoutRole(state, seat), config, seat, cell);
    return gain(seat, 'financier', extra);
  }
  return null;
}
