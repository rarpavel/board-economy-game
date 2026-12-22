/**
 * Trades: offer, counter, cancel, accept, reject, expire (engine-draft v9 §2.3, §4.6; spec v9 §5; К2, Р5-К2,
 * D43, D48, D58, D161, D229, D232, D238, D257, D268).
 */
import type { Action } from '../types/actions.ts';
import type { SeatId } from '../types/config.ts';
import type { MatchState, TradeBundle } from '../types/state.ts';
import {
  ceilDiv,
  cell,
  cellValue,
  groupHasLevels,
  groupOf,
  isOwnable,
  need,
  nominal,
  pay,
  roleOf,
  seat,
  top,
  type Ctx,
  type Draft,
  type DraftState,
  roleDef,
  closeOffers,
  emit,
} from './core.ts';
import { needSeat } from './seat-guards.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;
type Offer = DraftState['trades'][number];
type Terms = Pick<Offer, 'from' | 'to' | 'give' | 'get' | 'openedBeforeLimit'>;

function bundleValue(s: DraftState, b: Draft<TradeBundle>): number {
  return b.cash + b.cells.reduce((v, c) => v + cellValue(s, c), 0) + b.jailPass * s.config.jailFine;
}

function pairKey(a: SeatId, b: SeatId): string {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

function mortgageFee(s: DraftState, c: number): number {
  return ceilDiv(nominal(s, c) * s.config.mortgagedTakeFeeBp, 10000);
}

/** Every rule of a trade; returns the 10% fee each side pays for mortgaged cells it receives (D232). */
function tradeCheck(s: DraftState, o: Terms, accept: boolean): Record<number, number> {
  // D268 (spec §25 З7): cash goes one way only, or cash on both sides hides any gap from the 67% check.
  need(o.give.cash === 0 || o.get.cash === 0, 'TRADE_UNFAIR');
  const f = o.from;
  const t = o.to;
  need(f !== t && seat(s, f).status === 'active' && seat(s, t).status === 'active', 'NOT_ELIGIBLE');
  // D229: in the last round only an offer opened before the limit can still be accepted.
  need(!s.lastRound || (accept && o.openedBeforeLimit), 'TRADE_LAST_ROUND');
  const x = top(s);
  const debtor = x !== null && x.kind === 'debt' ? x.debtor : null;
  if (debtor !== null) {
    if (accept) need(debtor === f || debtor === t, 'BLOCKED_BY_INTERRUPT');
    if (debtor === f || debtor === t) need(!s.lastRound, 'TRADE_LAST_ROUND');
  }
  if (accept) {
    need(
      !s.interrupts.some((y) => y.kind === 'auction' || y.kind === 'liquidation'),
      'BLOCKED_BY_INTERRUPT',
    );
  }
  const sides: [SeatId, SeatId, Draft<TradeBundle>][] = [
    [f, t, o.give],
    [t, f, o.get],
  ];
  for (const [who, other, b] of sides) {
    need(b.cells.length <= s.config.trade.maxCellsPerSide, 'TRADE_LIMIT');
    need(b.cash >= 0, 'TRADE_ITEM_UNAVAILABLE');
    need(b.cash <= seat(s, who).cash, 'TRADE_ITEM_UNAVAILABLE');
    for (const c of b.cells) {
      need(isOwnable(s, c) && cell(s, c).owner === who, 'TRADE_ITEM_UNAVAILABLE');
      const g = groupOf(s, c);
      if (g !== null) need(!groupHasLevels(s, g), 'TRADE_GROUP_UPGRADED');
      // К2, D238: no trading a cell back to its previous owner until round r + 3.
      const mv = s.tradeMoves[c];
      if (mv !== undefined && mv.from === other && mv.to === who) {
        need(s.round - mv.round >= s.config.trade.reverseTradeLockRounds, 'TRADE_REVERSE_BLOCKED');
      }
    }
    if (b.jailPass === 1) {
      need(seat(s, who).jailPasses === 1, 'TRADE_ITEM_UNAVAILABLE');
      need(
        seat(s, other).jailPasses === 0 || (o.give.jailPass === 1 && o.get.jailPass === 1),
        'JAIL_PASS_LIMIT',
      );
    }
  }
  // К2: each side receives at least 67% of what it gives.
  const vg = bundleValue(s, o.give);
  const vt = bundleValue(s, o.get);
  const min = s.config.trade.minReceiveBp;
  need(vg + vt > 0 && 10000 * vt >= min * vg && 10000 * vg >= min * vt, 'TRADE_UNFAIR');
  const lim =
    roleOf(s, f) === 'negotiator' || roleOf(s, t) === 'negotiator'
      ? roleDef(s, 'negotiator').maxTradesPerPair
      : s.config.trade.maxTradesPerPair;
  need((s.pairTrades[pairKey(f, t)] ?? 0) < lim, 'TRADE_LIMIT');
  // D232, D257: the 10% fee is paid after the trade's cash moves; without the cash the trade does not happen.
  const delta: Record<number, number> = {
    [f]: o.get.cash - o.give.cash,
    [t]: o.give.cash - o.get.cash,
  };
  const fee: Record<number, number> = { [f]: 0, [t]: 0 };
  for (const c of o.give.cells)
    if (cell(s, c).mortgage !== null) fee[t] = (fee[t] ?? 0) + mortgageFee(s, c);
  for (const c of o.get.cells)
    if (cell(s, c).mortgage !== null) fee[f] = (fee[f] ?? 0) + mortgageFee(s, c);
  for (const who of [f, t]) {
    need(seat(s, who).cash + (delta[who] ?? 0) >= (fee[who] ?? 0), 'CASH_RESERVE_10PCT');
  }
  // D48, D238: a debtor's trade may not lower its cash, fee included.
  if (debtor !== null && (debtor === f || debtor === t)) {
    need((delta[debtor] ?? 0) - (fee[debtor] ?? 0) >= 0, 'DEBTOR_CASH_DECREASE');
  }
  return fee;
}

function bundle(b: TradeBundle): Draft<TradeBundle> {
  return { cash: b.cash, cells: [...b.cells], jailPass: b.jailPass };
}

function outgoingLimit(s: DraftState, i: SeatId): number {
  const x = top(s);
  const debtor = x !== null && x.kind === 'debt' ? x.debtor : null;
  return debtor === i ? s.config.trade.maxOutgoingDebtor : s.config.trade.maxOutgoingPerPlayer;
}

function outgoing(s: DraftState, i: SeatId): number {
  return Object.values(s.trades).filter((o) => o.from === i).length;
}

function ttlMs(s: DraftState, from: SeatId): number {
  const x = top(s);
  if (x !== null && x.kind === 'debt' && x.debtor === from) {
    return s.config.trade.debtorOfferTtlSec * 1000;
  }
  return roleOf(s, from) === 'negotiator'
    ? roleDef(s, 'negotiator').offerTtlSec * 1000
    : s.settings.tradeTtlSec * 1000;
}

function open(s: DraftState, seq: number, terms: Terms): void {
  s.lastOfferId += 1;
  s.trades[s.lastOfferId] = {
    id: s.lastOfferId,
    version: 1,
    ...terms,
    createdSeq: seq,
    ttlMs: ttlMs(s, terms.from),
    pausedWhileBlocked: false,
  };
}

export function tradeOffer(ctx: Ctx, a: Of<'TRADE_OFFER'>): void {
  const { s } = ctx;
  const i = needSeat(s, a.by);
  need(Number.isInteger(a.to) && a.to >= 0 && a.to < s.seats.length, 'NOT_ELIGIBLE');
  const terms: Terms = {
    from: i,
    to: a.to,
    give: bundle(a.give),
    get: bundle(a.get),
    openedBeforeLimit: false,
  };
  need(outgoing(s, i) < outgoingLimit(s, i), 'TRADE_LIMIT');
  tradeCheck(s, terms, false);
  open(s, a.seq, terms);
  emit(s, { type: 'TRADE_OFFERED', payload: { offerId: s.lastOfferId, from: i, to: a.to } });
}

/** D161: the old offer closes and a new one from the receiver opens. */
export function tradeCounter(ctx: Ctx, a: Of<'TRADE_COUNTER'>): void {
  const { s } = ctx;
  const i = needSeat(s, a.by);
  const o = s.trades[a.offerId];
  need(o !== undefined && o.to === i, 'TRADE_STALE');
  need(a.expectedVersion === o.version, 'OFFER_CHANGED');
  const terms: Terms = {
    from: i,
    to: o.from,
    give: bundle(a.give),
    get: bundle(a.get),
    openedBeforeLimit: false,
  };
  need(outgoing(s, i) < outgoingLimit(s, i), 'TRADE_LIMIT');
  tradeCheck(s, terms, false);
  closeOffers(s, (x) => x.id === a.offerId);
  open(s, a.seq, terms);
  emit(s, {
    type: 'TRADE_COUNTERED',
    payload: { offerId: s.lastOfferId, replaces: a.offerId, from: i, to: o.from },
  });
}

export function tradeAccept(ctx: Ctx, a: Of<'TRADE_ACCEPT'>): void {
  const { s } = ctx;
  const i = needSeat(s, a.by);
  const o = s.trades[a.offerId];
  need(o !== undefined && o.to === i, 'TRADE_STALE');
  need(a.expectedVersion === o.version, 'OFFER_CHANGED');
  tradeCheck(s, o, true);
  const f = o.from;
  const t = o.to;
  const net = o.give.cash - o.get.cash;
  emit(s, { type: 'TRADE_ACCEPTED', payload: { from: f, to: t } });
  if (net > 0) pay(s, f, t, net, 'trade');
  else if (net < 0) pay(s, t, f, -net, 'trade');
  const sides: [SeatId, SeatId, Draft<TradeBundle>][] = [
    [f, t, o.give],
    [t, f, o.get],
  ];
  for (const [who, other, b] of sides) {
    for (const c of b.cells) {
      const x = cell(s, c);
      x.owner = other;
      s.tradeMoves[c] = { from: who, to: other, round: s.round };
      if (x.mortgage !== null) {
        pay(s, other, null, mortgageFee(s, c), 'mortgageFee');
        x.mortgage.feePaid = true;
      }
    }
  }
  if (o.give.jailPass !== o.get.jailPass) {
    const [giver, receiver] = o.give.jailPass === 1 ? [f, t] : [t, f];
    seat(s, giver).jailPasses = 0;
    seat(s, receiver).jailPasses = 1;
  }
  const key = pairKey(f, t);
  s.pairTrades[key] = (s.pairTrades[key] ?? 0) + 1;
  const moved = new Set([...o.give.cells, ...o.get.cells]);
  closeOffers(s, (x) => x.id === o.id);
  closeOffers(s, (x) => [...x.give.cells, ...x.get.cells].some((c) => moved.has(c)), 'conflict');
}

export function tradeReject(ctx: Ctx, a: Of<'TRADE_REJECT'>): void {
  const o = ctx.s.trades[a.offerId];
  need(o !== undefined && o.to === a.by, 'TRADE_STALE');
  closeOffers(ctx.s, (x) => x.id === a.offerId);
  emit(ctx.s, { type: 'TRADE_REJECTED', payload: { offerId: o.id, from: o.from, to: o.to } });
}

export function tradeCancel(ctx: Ctx, a: Of<'TRADE_CANCEL'>): void {
  const o = ctx.s.trades[a.offerId];
  need(o !== undefined && o.from === a.by, 'TRADE_STALE');
  closeOffers(ctx.s, (x) => x.id === a.offerId);
  emit(ctx.s, { type: 'TRADE_CANCELLED', payload: { offerId: o.id, from: o.from, to: o.to } });
}

export function tradeExpire(ctx: Ctx, a: Of<'SYS_TRADE_EXPIRE'>): void {
  const o = ctx.s.trades[a.offerId];
  need(o !== undefined, 'TRADE_STALE');
  closeOffers(ctx.s, (x) => x.id === a.offerId);
  emit(ctx.s, { type: 'TRADE_EXPIRED', payload: { offerId: o.id, from: o.from, to: o.to } });
}

/** What an offer depends on: its cells (owner, mortgage, upgrades in the group) and whether each side can pay. */
function fingerprint(s: MatchState, o: Offer): string {
  const d = s as unknown as DraftState;
  const out: unknown[] = [];
  const sides: [SeatId, Draft<TradeBundle>][] = [
    [o.from, o.give],
    [o.to, o.get],
  ];
  for (const [who, b] of sides) {
    for (const c of b.cells) {
      const x = cell(d, c);
      const g = groupOf(d, c);
      out.push([c, x.owner, x.mortgage, g !== null && groupHasLevels(d, g)]);
    }
    const p = seat(d, who);
    out.push([p.cash >= b.cash, p.jailPasses >= b.jailPass]);
  }
  return JSON.stringify(out);
}

/** D43, D261: an action that changed an offer's items bumps its version. */
export function bumpOfferVersions(prev: MatchState, next: DraftState): void {
  if (next.status === 'finished') return;
  for (const [k, o] of Object.entries(next.trades)) {
    const before = prev.trades[Number(k)];
    if (before === undefined) continue;
    if (fingerprint(prev, before as Offer) !== fingerprint(next as unknown as MatchState, o)) {
      o.version += 1;
    }
  }
}
