/**
 * «Роль: +N» of the results (spec §9, D9; texts-v1 §9.2): how much money each seat's role gave it over the match.
 * Worked out from the journal alone, so a restored room gives the same numbers: every journaled action that moved
 * a seat's cash is applied once more to the same state with that seat playing no role, and the difference in the
 * seat's cash is the role's share (the traveler's start bonus, the logist's infrastructure rent, the builder's and
 * the auctioneer's discounts, the financier's bigger mortgage and free redeem).
 *
 * The financier's bigger mortgage is a loan: its extra part is taken back when the same seat redeems the cell, so
 * a mortgage and redeem cycle leaves only the waived fee.
 *
 * Not counted: an action the seat could not have made without its role (the engine rejects it), a role's share
 * that is paid later through a debt (the debt is already fixed when it is paid), and a share in an action that
 * goes another way without the role (the start bonus that covered a rent in the same roll would open a debt).
 */
import { reduce, type MatchState, type SeatId } from '@rollisle/engine';
import type { JournalEntry } from './match.ts';
import { runAll } from './slices.ts';

function withoutRole(state: MatchState, seat: SeatId): MatchState {
  return { ...state, seats: state.seats.map((s) => (s.seat === seat ? { ...s, role: null } : s)) };
}

const cashOf = (state: MatchState, seat: SeatId): number =>
  state.seats.find((s) => s.seat === seat)?.cash ?? 0;

/** Money the role gave each seat, by seat index; 0 for a seat whose role moved nothing. */
export function roleGains(journal: readonly JournalEntry[]): readonly number[] {
  return runAll(roleGainSteps(journal));
}

/** `roleGains` as steps, one per journal entry, for `runInSlices` (#127). */
export function* roleGainSteps(
  journal: readonly JournalEntry[],
): Generator<void, readonly number[]> {
  let state = null as unknown as MatchState;
  const totals: number[] = [];
  /** The part of a mortgage that only the role gave, by cell: a loan, taken back when that seat redeems. */
  const lent = new Map<number, { seat: SeatId; extra: number }>();
  for (const e of journal) {
    const r = reduce(state, e.action);
    if (!r.ok) throw new Error(`journal seq ${e.seq} rejected on replay: ${r.error}`);
    if (state !== null) {
      for (const s of state.seats) {
        const after = cashOf(r.state, s.seat);
        if (s.role === null || after === s.cash) continue;
        const alt = counterfactual(state, s.seat, e);
        if (alt === null) continue;
        const share = after - cashOf(alt, s.seat);
        if (share > 0) totals[s.seat] = (totals[s.seat] ?? 0) + share;
        r.state.cells.forEach((c, i) => {
          const was = state.cells[i]?.mortgage ?? null;
          const base = alt.cells[i]?.mortgage ?? null;
          if (was !== null || c.mortgage === null || c.owner !== s.seat || base === null) return;
          const extra = c.mortgage.principal - base.principal;
          if (extra > 0) lent.set(i, { seat: s.seat, extra });
        });
      }
      r.state.cells.forEach((c, i) => {
        const loan = lent.get(i);
        if (loan === undefined || c.mortgage !== null) return;
        lent.delete(i);
        // Redeemed by the seat that took it: the bigger principal went back, only the waived fee stays.
        if (c.owner === loan.seat) totals[loan.seat] = (totals[loan.seat] ?? 0) - loan.extra;
      });
    }
    state = r.state;
    yield;
  }
  return Array.from({ length: state?.seats.length ?? 0 }, (_, i) => Math.max(0, totals[i] ?? 0));
}

/** The same action on the same state with the seat playing no role; null when it cannot be applied so. */
function counterfactual(state: MatchState, seat: SeatId, e: JournalEntry): MatchState | null {
  try {
    const alt = reduce(withoutRole(state, seat), e.action);
    return alt.ok ? alt.state : null;
  } catch {
    // A state that never happened in a real match may trip an engine invariant: no share is counted.
    return null;
  }
}
