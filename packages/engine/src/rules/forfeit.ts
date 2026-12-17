/**
 * «Здатися» (FORFEIT): at once on one's own turn or debt, deferred during someone else's interrupt
 * (engine-draft v9 §4.8; spec v9 §7; D42, D59, D225, D237, D255).
 */
import type { Action } from '../types/actions.ts';
import type { SeatId } from '../types/config.ts';
import { autoClose, pushAuction } from './auction.ts';
import {
  closeOffers,
  creditorSeat,
  emit,
  live,
  seat,
  top,
  type Ctx,
  type DraftState,
} from './core.ts';
import { bankrupt } from './debt.ts';
import { finishMatch } from './finish.ts';
import { needSeat } from './seat-guards.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

/**
 * D225: the seat stops acting now and its place is fixed; debts owed to it become debts to the bank; its offers
 * close. Its lots wait in pendingSurrenders until the interrupt stack is empty. One seat left ends the match.
 */
function surrenderNow(s: DraftState, i: SeatId): void {
  s.pendingSurrenders.push(i);
  s.eliminated.push(i);
  for (const x of s.interrupts) {
    if ((x.kind === 'debt' || x.kind === 'liquidation') && creditorSeat(x.creditor) === i) {
      x.creditor = { kind: 'bank' };
    }
  }
  closeOffers(s, (o) => o.from === i || o.to === i, 'seatLeft');
  if (live(s).length <= 1) finishMatch(s, 'lastStanding');
}

export function forfeit(ctx: Ctx, a: Of<'FORFEIT'>): void {
  const { s } = ctx;
  const i = needSeat(s, a.by);
  // D255: 'surrendered' from the moment of FORFEIT.
  seat(s, i).status = 'surrendered';
  emit(s, { type: 'SURRENDERED', payload: { seat: i } });
  const x = top(s);
  if (x !== null && x.kind === 'debt' && x.debtor === i) {
    s.interrupts.pop();
    bankrupt(s, i, creditorSeat(x.creditor), x.amount);
    return;
  }
  if (x !== null) {
    surrenderNow(s, i);
    if (s.status === 'finished') return;
    if (x.kind === 'auction') {
      const leads = x.high !== null && x.high.seat === i;
      if (x.eligible.includes(i) && !x.passed.includes(i) && !leads) {
        x.passed.push(i);
        emit(s, { type: 'AUCTION_PASSED', payload: { seat: i, cell: x.cell } });
        autoClose(s);
      } else if (leads) autoClose(s);
    }
    return;
  }
  const t = s.turn;
  const cc = s.cardChoice;
  if (cc !== null && cc.seat === i) {
    s.deck.discard.push(cc.cardId);
    s.cardChoice = null;
    if (t !== null) t.phase = 'postRoll';
  }
  if (t !== null && t.seat === i && t.phase === 'awaitBuy') {
    surrenderNow(s, i);
    if (s.status === 'finished') return;
    t.phase = 'postRoll';
    pushAuction(s, seat(s, i).position, 'declined');
    return;
  }
  bankrupt(s, i, null, 0);
}
