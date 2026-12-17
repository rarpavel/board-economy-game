/**
 * Debt and bankruptcy (engine-draft v9 §2.2, §4.8; spec v9 §7; D42, D227, D237, D238).
 */
import type { Action } from '../types/actions.ts';
import type { SeatId } from '../types/config.ts';
import { pushAuction, settle } from './auction.ts';
import { sellUpgrade, mortgageCell } from './build.ts';
import {
  cell,
  creditorSeat,
  groupOf,
  holdsAssets,
  levelPrice,
  liquidationValue,
  live,
  need,
  nominal,
  owned,
  pay,
  seat,
  toCreditor,
  top,
  type Ctx,
  type DraftDebt,
  type DraftLiquidation,
  type DraftState,
  closeOffers,
  emit,
} from './core.ts';
import { finishMatch } from './finish.ts';
import { needSeat } from './seat-guards.ts';
import { move } from './turn.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

function needOwnDebt(s: DraftState, by: SeatId): DraftDebt {
  needSeat(s, by);
  const d = top(s);
  need(d !== null && d.kind === 'debt' && d.debtor === by, 'WRONG_PHASE');
  return d;
}

/** Pays the top debt and continues the turn the way the debt says (a move after the jail fine). */
export function payDebt(ctx: Ctx, i: SeatId, d: DraftDebt): void {
  const { s } = ctx;
  s.interrupts.pop();
  pay(s, i, creditorSeat(d.creditor), d.amount, d.cause);
  emit(s, { type: 'DEBT_SETTLED', payload: { debtor: i } });
  if (d.resume.kind === 'move') move(ctx, i, d.resume.steps);
  settle(s);
}

export function debtPay(ctx: Ctx, a: Of<'DEBT_PAY'>): void {
  const d = needOwnDebt(ctx.s, a.by);
  need(seat(ctx.s, a.by).cash >= d.amount, 'DEBT_NOT_COVERED');
  payDebt(ctx, a.by, d);
}

/** Allowed only when selling and mortgaging everything still cannot cover the debt (§4.8). */
export function declareBankruptcy(ctx: Ctx, a: Of<'DECLARE_BANKRUPTCY'>): void {
  const { s } = ctx;
  const d = needOwnDebt(s, a.by);
  need(liquidationValue(s, a.by) < d.amount, 'BANKRUPTCY_NOT_ALLOWED');
  s.interrupts.pop();
  bankrupt(s, a.by, creditorSeat(d.creditor), d.amount);
}

/**
 * Debt timeout (D238): sell upgrades from the most expensive level price (lowest cell first), then mortgage from the
 * cheapest nominal; pay if that covers the debt, otherwise go bankrupt.
 */
export function timeoutDebt(ctx: Ctx): void {
  const { s } = ctx;
  const d = top(s);
  need(d !== null && d.kind === 'debt', 'WRONG_PHASE');
  const i = d.debtor;
  const p = seat(s, i);
  while (p.cash < d.amount) {
    const ups = owned(s, i).filter((c) => cell(s, c).level > 0);
    if (ups.length > 0) {
      const price = (c: number): number => {
        const g = groupOf(s, c);
        return g === null ? 0 : levelPrice(s, g);
      };
      const best = ups.reduce((b, c) => (price(c) > price(b) ? c : b));
      sellUpgrade(s, i, best);
      continue;
    }
    const free = owned(s, i).filter((c) => cell(s, c).mortgage === null);
    if (free.length === 0) break;
    const cheapest = free.reduce((b, c) => (nominal(s, c) < nominal(s, b) ? c : b));
    mortgageCell(s, i, cheapest);
  }
  if (p.cash >= d.amount) payDebt(ctx, i, d);
  else {
    s.interrupts.pop();
    bankrupt(s, i, creditorSeat(d.creditor), d.amount);
  }
}

/**
 * Bankruptcy (§4.8, D42): upgrades are sold, the creditor (if still in the match) gets up to the debt from the
 * cash, the rest of the cash goes to the bank, the jail pass returns to the deck. The seat is out at once (D238);
 * its lots go to liquidation auctions in cell order, unless one seat is left (D237).
 */
export function bankrupt(s: DraftState, i: SeatId, creditor: SeatId | null, owedIn: number): void {
  const p = seat(s, i);
  for (const c of owned(s, i)) while (cell(s, c).level > 0) sellUpgrade(s, i, c);
  const creditorOk = creditor !== null && holdsAssets(s, creditor);
  const toCreditor_ = creditorOk ? Math.min(p.cash, owedIn) : 0;
  if (creditorOk && toCreditor_ > 0) pay(s, i, creditor, toCreditor_, 'bankruptcy');
  const owed = owedIn - toCreditor_;
  pay(s, i, null, p.cash, 'bankruptcy');
  if (p.jailPasses > 0) {
    p.jailPasses = 0;
    s.deck.discard.push(passCardId(s));
  }
  p.upgradeDiscountToken = 0;
  // D255: a surrendered seat keeps its status.
  if (p.status !== 'surrendered') p.status = 'bankrupt';
  if (!s.eliminated.includes(i)) s.eliminated.push(i);
  emit(s, { type: 'BANKRUPT', payload: { seat: i, creditor: creditorOk ? creditor : null } });
  closeOffers(s, (o) => o.from === i || o.to === i, 'seatLeft');
  for (const x of s.interrupts) {
    if (x.kind === 'debt' && x.creditor.kind === 'player' && x.creditor.seat === i) {
      x.creditor = { kind: 'bank' };
    }
  }
  const queue = owned(s, i);
  if (live(s).length <= 1) {
    for (const c of queue) {
      const x = cell(s, c);
      x.owner = null;
      x.mortgage = null;
      x.level = 0;
    }
    finishMatch(s, 'lastStanding');
    return;
  }
  const liq: DraftLiquidation = {
    kind: 'liquidation',
    debtor: i,
    creditor: toCreditor(creditorOk ? creditor : null),
    owedRemaining: owed,
    queue,
  };
  s.interrupts.push(liq);
  emit(s, {
    type: 'LIQUIDATION_STARTED',
    payload: { debtor: i, creditor: creditorOk ? creditor : null },
  });
  nextLot(s, liq);
}

/** The next liquidation lot goes to auction; with the queue empty the liquidation ends. */
export function nextLot(s: DraftState, liq: DraftLiquidation): void {
  const c = liq.queue.shift();
  if (c !== undefined) {
    pushAuction(s, c, 'liquidation', { liquidationOf: liq.debtor });
    return;
  }
  if (top(s) !== liq) throw new Error('invariant: liquidation is not on top');
  s.interrupts.pop();
  settle(s);
}

/** The jail pass card (#14, effect choice with jailPass). */
export function passCardId(s: DraftState): string {
  const c = s.config.deck.find(
    (x) => x.effect.type === 'choice' && x.effect.options.some((o) => o.type === 'jailPass'),
  );
  if (c === undefined) throw new Error('config has no jail pass card');
  return c.id;
}
