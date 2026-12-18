/**
 * «Роль: +N» of the results (spec §9, D9; texts-v1 §9.2): how much money each seat's role gave it over the match.
 * Worked out from the journal alone, so a restored room gives the same numbers: every journaled action that moved
 * a seat's cash is applied once more to the same state with that seat playing no role, and the difference in the
 * seat's cash is the role's share (the traveler's start bonus, the logist's infrastructure rent, the builder's and
 * the auctioneer's discounts, the financier's bigger mortgage and free redeem).
 *
 * Not counted: an action the seat could not have made without its role (the engine rejects it), and a role's
 * share that is paid later through a debt (the debt is already fixed when it is paid).
 */
import { reduce, type MatchState, type SeatId } from '@rollisle/engine';
import type { JournalEntry } from './match.ts';

function withoutRole(state: MatchState, seat: SeatId): MatchState {
  return { ...state, seats: state.seats.map((s) => (s.seat === seat ? { ...s, role: null } : s)) };
}

const cashOf = (state: MatchState, seat: SeatId): number =>
  state.seats.find((s) => s.seat === seat)?.cash ?? 0;

/** Money the role gave each seat, by seat index; 0 for a seat whose role moved nothing. */
export function roleGains(journal: readonly JournalEntry[]): readonly number[] {
  let state = null as unknown as MatchState;
  const totals: number[] = [];
  for (const e of journal) {
    const r = reduce(state, e.action);
    if (!r.ok) throw new Error(`journal seq ${e.seq} rejected on replay: ${r.error}`);
    if (state !== null) {
      for (const s of state.seats) {
        const after = cashOf(r.state, s.seat);
        if (s.role === null || after === s.cash) continue;
        const alt = reduce(withoutRole(state, s.seat), e.action);
        if (!alt.ok) continue;
        const share = after - cashOf(alt.state, s.seat);
        if (share > 0) totals[s.seat] = (totals[s.seat] ?? 0) + share;
      }
    }
    state = r.state;
  }
  return Array.from({ length: state?.seats.length ?? 0 }, (_, i) => totals[i] ?? 0);
}
