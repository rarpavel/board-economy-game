/**
 * Auctions: declined/timeout purchase, liquidation lots and «Торги на площі» (engine-draft v9 §2.2, §4.4;
 * spec v9 §4; D47, D101, D198, D225, D227, D235, D257, Р5-К1).
 */
import type { Action } from '../types/actions.ts';
import type { CellIndex, SeatId } from '../types/config.ts';
import {
  bp,
  cell,
  cellValue,
  ceilDiv,
  ceilF,
  floorF,
  frac,
  holdsAssets,
  live,
  mul,
  need,
  nominal,
  pay,
  roleOf,
  seat,
  top,
  type Ctx,
  type DraftAuction,
  type DraftLiquidation,
  type DraftState,
  roleDef,
  bankPays,
  emit,
} from './core.ts';
import { bankrupt, nextLot } from './debt.ts';
import { needSeat } from './seat-guards.ts';
import { startNextTurn } from './turn.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

/** «Торги на площі» card effect (#7): bonus and cap in basis points (D101, D198). */
function torgyEffect(s: DraftState): { bonusBp: number; maxBidBp: number } {
  for (const c of s.config.deck) {
    if (c.effect.type !== 'choice') continue;
    for (const o of c.effect.options) {
      if (o.type === 'auctionOwnWithBonus') return { bonusBp: o.bonusBp, maxBidBp: o.maxBidBp };
    }
  }
  throw new Error('config has no «Торги на площі» card');
}

/** Minimum raise: the first UX step of the nominal, rounded up (§4.4). */
export function auctionStep(s: DraftState, au: { nominal: number }): number {
  return ceilF(mul(frac(au.nominal), bp(s.config.auction.stepsBp[0])));
}

/**
 * Opens an auction on `c`. Bidders: seats still in the match except the seller (D225, D227). The opening bid is
 * half of the cell value (a mortgaged lot is worth its value after redemption). Closes at once with no bidders.
 */
export function pushAuction(
  s: DraftState,
  c: CellIndex,
  reason: DraftAuction['reason'],
  opts: { seller?: SeatId; liquidationOf?: SeatId } = {},
): void {
  const nom = nominal(s, c);
  const x = cell(s, c);
  const base = x.mortgage !== null ? cellValue(s, c) : nom;
  const eligible = live(s).filter((j) => j !== opts.seller);
  const au: DraftAuction = {
    kind: 'auction',
    cell: c,
    reason,
    nominal: nom,
    minBid: ceilF(mul(frac(base), bp(s.config.auction.minBidBp))),
    maxBid: reason === 'cardTrade' ? floorF(mul(frac(nom), bp(torgyEffect(s).maxBidBp))) : null,
    high: null,
    passed: [],
    eligible,
    mortgaged: x.mortgage !== null,
    proceedsTo:
      reason === 'cardTrade' && opts.seller !== undefined
        ? { kind: 'seller', seat: opts.seller }
        : opts.liquidationOf !== undefined
          ? { kind: 'liquidation', debtor: opts.liquidationOf }
          : { kind: 'bank' },
  };
  if (opts.seller !== undefined) au.seller = opts.seller;
  s.interrupts.push(au);
  emit(s, {
    type: 'AUCTION_OPENED',
    payload: { cell: c, reason, minBid: au.minBid, maxBid: au.maxBid },
  });
  if (eligible.length === 0) closeAuction(s);
}

function topAuction(s: DraftState): DraftAuction {
  const au = top(s);
  need(au !== null && au.kind === 'auction', 'WRONG_PHASE');
  return au;
}

export function bid(ctx: Ctx, a: Of<'BID'>): void {
  const { s } = ctx;
  const i = needSeat(s, a.by);
  const au = topAuction(s);
  need(au.eligible.includes(i), 'NOT_ELIGIBLE');
  need(!au.passed.includes(i), 'PASSED');
  const h = au.high;
  need(a.expectedHigh === (h === null ? null : h.bid), 'STALE_HIGH');
  need(h === null || h.seat !== i, 'ALREADY_HIGH_BIDDER');
  let lo = h !== null ? h.bid + auctionStep(s, au) : au.minBid;
  if (au.maxBid !== null) {
    need(a.amount <= au.maxBid, 'BID_ABOVE_CAP');
    // D235: the last step is clamped to the cap.
    if (lo > au.maxBid && (h === null || h.bid < au.maxBid)) lo = au.maxBid;
  }
  need(a.amount >= lo, 'BID_TOO_LOW');
  const cash = seat(s, i).cash;
  need(a.amount <= cash, 'INSUFFICIENT_CASH');
  // D50, D257: the buyer of a mortgaged lot keeps cash for the 10% fee.
  if (au.mortgaged) {
    need(
      cash - a.amount >= ceilDiv(au.nominal * s.config.mortgagedTakeFeeBp, 10000),
      'CASH_RESERVE_10PCT',
    );
  }
  au.high = { seat: i, bid: a.amount };
  emit(s, { type: 'BID_PLACED', payload: { seat: i, cell: au.cell, amount: a.amount } });
  // D225: a surrendered leader that was outbid passes automatically.
  for (const j of s.pendingSurrenders) {
    if (au.eligible.includes(j) && !au.passed.includes(j) && j !== i) {
      au.passed.push(j);
      emit(s, { type: 'AUCTION_PASSED', payload: { seat: j, cell: au.cell } });
    }
  }
  // D235: a bid exactly at the cap closes «Торги».
  if (au.maxBid !== null && a.amount === au.maxBid) {
    closeAuction(s);
    return;
  }
  autoClose(s);
}

export function auctionPass(ctx: Ctx, a: Of<'AUCTION_PASS'>): void {
  const { s } = ctx;
  const i = needSeat(s, a.by);
  const au = topAuction(s);
  need(au.eligible.includes(i) && !au.passed.includes(i), 'PASSED');
  need(au.high === null || au.high.seat !== i, 'ALREADY_HIGH_BIDDER');
  au.passed.push(i);
  emit(s, { type: 'AUCTION_PASSED', payload: { seat: i, cell: au.cell } });
  autoClose(s);
}

export function sysAuctionClose(ctx: Ctx): void {
  topAuction(ctx.s);
  closeAuction(ctx.s);
}

/** Closes when every eligible seat passed except the leader. */
export function autoClose(s: DraftState): void {
  const au = top(s);
  if (au === null || au.kind !== 'auction') return;
  const hs = au.high?.seat ?? null;
  if (au.eligible.every((j) => au.passed.includes(j) || j === hs)) closeAuction(s);
}

function liquidationBelow(s: DraftState, debtor: SeatId): DraftLiquidation {
  const liq = top(s);
  if (liq === null || liq.kind !== 'liquidation' || liq.debtor !== debtor) {
    throw new Error('invariant: liquidation auction without its liquidation');
  }
  return liq;
}

/**
 * Settles the top auction. The auctioneer pays 90% except on liquidation lots. «Торги»: the seller gets the bid
 * and a bank bonus of 10% of min(bid, nominal). Liquidation: the creditor is paid first, the rest goes to the bank
 * (D227). A mortgaged lot costs its buyer the 10% fee (D257). No bids: the lot goes back to the bank, except «Торги».
 */
export function closeAuction(s: DraftState): void {
  const au = s.interrupts.pop();
  if (au === undefined || au.kind !== 'auction') throw new Error('invariant: no auction to close');
  const x = cell(s, au.cell);
  const liq =
    au.proceedsTo.kind === 'liquidation' ? liquidationBelow(s, au.proceedsTo.debtor) : null;
  const h = au.high;
  if (h !== null) {
    const w = h.seat;
    const discount =
      roleOf(s, w) === 'auctioneer' && au.reason !== 'liquidation'
        ? roleDef(s, 'auctioneer').auctionPayDiscountBp
        : 0;
    const amount = ceilF(mul(frac(h.bid), bp(10000 - discount)));
    if (au.proceedsTo.kind === 'seller') {
      const seller = au.proceedsTo.seat;
      pay(s, w, seller, amount, 'auction');
      bankPays(
        s,
        seller,
        floorF(mul(frac(Math.min(h.bid, au.nominal)), bp(torgyEffect(s).bonusBp))),
        'auctionBonus',
      );
    } else if (liq !== null) {
      const cr = liq.creditor.kind === 'player' ? liq.creditor.seat : null;
      const toCreditor =
        cr !== null && holdsAssets(s, cr) ? Math.min(amount, liq.owedRemaining) : 0;
      if (cr !== null && toCreditor > 0) {
        pay(s, w, cr, toCreditor, 'liquidation');
        liq.owedRemaining -= toCreditor;
      }
      pay(s, w, null, amount - toCreditor, 'auction');
    } else {
      pay(s, w, null, amount, 'auction');
    }
    x.owner = w;
    if (x.mortgage !== null) {
      pay(s, w, null, ceilDiv(au.nominal * s.config.mortgagedTakeFeeBp, 10000), 'mortgageFee');
      x.mortgage.feePaid = true;
    }
    emit(s, { type: 'AUCTION_CLOSED', payload: { cell: au.cell, winner: w, amount } });
  } else {
    if (au.reason !== 'cardTrade') {
      x.owner = null;
      x.mortgage = null;
      x.builtAtGlobalTurn = null;
    }
    emit(s, { type: 'AUCTION_CLOSED', payload: { cell: au.cell, winner: null, amount: 0 } });
  }
  if (liq !== null) nextLot(s, liq);
  else settle(s);
}

/**
 * D225: with an empty interrupt stack, deferred surrenders are processed one by one (a pending purchase of the
 * surrendering seat goes to auction first); then a turn whose seat left passes on.
 */
export function settle(s: DraftState): void {
  while (s.status !== 'finished' && s.interrupts.length === 0 && s.pendingSurrenders.length > 0) {
    const i = s.pendingSurrenders[0] as SeatId;
    const t = s.turn;
    if (t !== null && t.seat === i && t.phase === 'awaitBuy') {
      t.phase = 'postRoll';
      pushAuction(s, seat(s, i).position, 'declined');
      continue;
    }
    s.pendingSurrenders.shift();
    bankrupt(s, i, null, 0);
  }
  const t = s.turn;
  if (
    s.status !== 'finished' &&
    s.interrupts.length === 0 &&
    t !== null &&
    !holdsAssets(s, t.seat)
  ) {
    const cc = s.cardChoice;
    if (cc !== null) {
      s.deck.discard.push(cc.cardId);
      s.cardChoice = null;
    }
    startNextTurn(s, t.seat);
  }
}
