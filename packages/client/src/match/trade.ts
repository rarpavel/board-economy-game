/**
 * Trade drafts and offers for the grey client (ux-spec-v2 §6.7, #53). Mirrors the engine checks of TRADE_OFFER and
 * TRADE_ACCEPT (engine rules/trades.ts) so the card can grey out «Надіслати» / «Прийняти» and say why; the room stays
 * the judge and rejects anything this misses.
 */
import type { Config, State } from '../board/model.ts';

export type Seat = State['seats'][number]['seat'];

export interface Bundle {
  readonly cash: number;
  readonly cells: readonly number[];
  readonly jailPass: 0 | 1;
}

export interface Draft {
  readonly from: Seat;
  readonly to: Seat;
  readonly give: Bundle;
  readonly get: Bundle;
}

export type Offer = State['trades'][number];

export const EMPTY_BUNDLE: Bundle = { cash: 0, cells: [], jailPass: 0 };

function ceilBp(amount: number, bp: number): number {
  return Math.ceil((amount * bp) / 10000);
}

/** Nominal price of an ownable cell, null for other cells. */
export function nominalOf(config: Config, cell: number): number | null {
  const def = config.board[cell];
  if (def?.kind === 'property') return config.groups[def.group]?.price ?? null;
  if (def?.kind === 'infra') return config.infra.price;
  return null;
}

function groupOf(config: Config, cell: number): string | null {
  const def = config.board[cell];
  return def?.kind === 'property' ? def.group : null;
}

function groupCells(config: Config, group: string): number[] {
  return config.board.flatMap((d, i) => (d.kind === 'property' && d.group === group ? [i] : []));
}

/** Value for trades: nominal, minus the redeem cost when mortgaged (engine cellValue). */
export function cellValue(state: State, config: Config, cell: number): number {
  const nominal = nominalOf(config, cell) ?? 0;
  const c = state.cells[cell];
  if (c?.mortgage == null || c.owner === null) return nominal;
  const owner = state.seats.find((s) => s.seat === c.owner);
  const free = owner?.role === 'financier' || c.mortgage.feePaid;
  return nominal - (c.mortgage.principal + (free ? 0 : ceilBp(nominal, config.redeemFeeBp)));
}

export function bundleValue(state: State, config: Config, b: Bundle): number {
  return (
    b.cash +
    b.cells.reduce((v, c) => v + cellValue(state, config, c), 0) +
    b.jailPass * config.jailFine
  );
}

/** Cells a seat may put into a trade: its own, in a group without levels, not locked by a reverse trade. */
export function tradableCells(state: State, config: Config, who: Seat, other: Seat): number[] {
  const out: number[] = [];
  for (const c of state.cells) {
    if (c.owner !== who || nominalOf(config, c.index) === null) continue;
    const g = groupOf(config, c.index);
    if (g !== null && groupCells(config, g).some((i) => (state.cells[i]?.level ?? 0) > 0)) continue;
    const mv = state.tradeMoves[c.index as keyof State['tradeMoves']];
    if (
      mv !== undefined &&
      mv.from === other &&
      mv.to === who &&
      state.round - mv.round < config.trade.reverseTradeLockRounds
    ) {
      continue;
    }
    out.push(c.index);
  }
  return out;
}

export function pairKey(a: Seat, b: Seat): string {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

export interface PairLimit {
  readonly used: number;
  readonly limit: number;
}

export function pairLimit(state: State, config: Config, a: Seat, b: Seat): PairLimit {
  const role = (s: Seat): string | null => state.seats.find((x) => x.seat === s)?.role ?? null;
  const negotiator = config.roles.negotiator;
  const limit =
    (role(a) === 'negotiator' || role(b) === 'negotiator') && negotiator.id === 'negotiator'
      ? negotiator.maxTradesPerPair
      : config.trade.maxTradesPerPair;
  return { used: state.pairTrades[pairKey(a, b)] ?? 0, limit };
}

export type Problem =
  | { readonly kind: 'lastRound' }
  | { readonly kind: 'pairLimit'; readonly used: number; readonly limit: number }
  | { readonly kind: 'unfair' }
  | { readonly kind: 'cashBothSides' }
  | { readonly kind: 'cash' }
  | { readonly kind: 'empty' };

export interface Check {
  readonly giveValue: number;
  readonly getValue: number;
  /** What the sender gets back, as a whole percent of what it gives; null when it gives nothing. */
  readonly percent: number | null;
  readonly problems: readonly Problem[];
}

/** The engine's tradeCheck, short of the item checks the draft UI already enforces. */
export function checkDraft(state: State, config: Config, d: Draft, accept = false): Check {
  const giveValue = bundleValue(state, config, d.give);
  const getValue = bundleValue(state, config, d.get);
  const problems: Problem[] = [];
  if (state.lastRound && !accept) problems.push({ kind: 'lastRound' });
  const pair = pairLimit(state, config, d.from, d.to);
  if (pair.used >= pair.limit) problems.push({ kind: 'pairLimit', ...pair });
  const min = config.trade.minReceiveBp;
  // D269 (spec §25 З8): cash goes one way only.
  if (d.give.cash > 0 && d.get.cash > 0) problems.push({ kind: 'cashBothSides' });
  if (giveValue + getValue === 0) problems.push({ kind: 'empty' });
  else if (10000 * getValue < min * giveValue || 10000 * giveValue < min * getValue) {
    problems.push({ kind: 'unfair' });
  }
  const cash = (s: Seat): number => state.seats.find((x) => x.seat === s)?.cash ?? 0;
  if (d.give.cash > cash(d.from) || d.get.cash > cash(d.to)) problems.push({ kind: 'cash' });
  const percent = giveValue === 0 ? null : Math.floor((100 * getValue) / giveValue);
  return { giveValue, getValue, percent, problems };
}

/**
 * Clarity audit r1 H5: how much would make an unfair draft fair, for a sentence instead of a percent. `ask` = the sender
 * asks too much and must add this much to what it gives; `give` = the sender gives too much and may ask this much more.
 */
export function unfairGap(
  config: Config,
  check: Pick<Check, 'giveValue' | 'getValue'>,
): { readonly side: 'ask' | 'give'; readonly amount: number } | null {
  const min = config.trade.minReceiveBp;
  const need = (v: number): number => Math.ceil((v * min) / 10000);
  if (check.getValue < need(check.giveValue)) {
    return { side: 'give', amount: need(check.giveValue) - check.getValue };
  }
  if (check.giveValue < need(check.getValue)) {
    return { side: 'ask', amount: need(check.getValue) - check.giveValue };
  }
  return null;
}

/**
 * Clarity audit r2 H2: the money one side may put in for the trade to pass the 67 % rule, all else as drafted. `field`
 * is the side whose cash moves: the one that already has cash (cash goes one way, D269), else the one the gap says to
 * add to. The bounds hold the other side's cash at 0 and stop at the payer's cash; null when no amount works.
 */
export interface CashRange {
  readonly field: 'give' | 'get';
  readonly min: number;
  readonly max: number;
}

export function cashRange(state: State, config: Config, d: Draft): CashRange | null {
  const minBp = config.trade.minReceiveBp;
  const giveItems = bundleValue(state, config, { ...d.give, cash: 0 });
  const getItems = bundleValue(state, config, { ...d.get, cash: 0 });
  let field: 'give' | 'get';
  if (d.give.cash > 0) field = 'give';
  else if (d.get.cash > 0) field = 'get';
  else {
    const gap = unfairGap(config, { giveValue: giveItems, getValue: getItems });
    if (gap === null) return null;
    field = gap.side === 'ask' ? 'give' : 'get';
  }
  // The cash side's items `mine` plus x against the other side's `theirs`: minBp × (mine + x) ≤ 10000 × theirs and
  // minBp × theirs ≤ 10000 × (mine + x).
  const mine = field === 'give' ? giveItems : getItems;
  const theirs = field === 'give' ? getItems : giveItems;
  const payer = field === 'give' ? d.from : d.to;
  const cash = state.seats.find((x) => x.seat === payer)?.cash ?? 0;
  const min = Math.max(0, Math.ceil((minBp * theirs) / 10000) - mine);
  const max = Math.min(cash, Math.floor((10000 * theirs) / minBp) - mine);
  return min <= max && max > 0 ? { field, min, max } : null;
}

/** The fair badge only when the sides are close (within 10 %): an overpayment that the rules allow is not «Чесно». */
export function nearlyEven(check: Pick<Check, 'giveValue' | 'getValue'>): boolean {
  const lo = Math.min(check.giveValue, check.getValue);
  const hi = Math.max(check.giveValue, check.getValue);
  return hi > 0 && 10 * hi <= 11 * lo;
}

/**
 * «Торги»-free price cap of a trade (Р4-К1, D132): the most cash one may ask for a holding worth `value`, so that
 * the payer still gets ≥67% of what it pays.
 */
export function priceCap(config: Config, value: number): number {
  return Math.floor((value * 10000) / config.trade.minReceiveBp);
}

/** Seats whose group a trade completes or breaks (M06b): a group fully owned before or after by one seat. */
export function groupChanges(state: State, config: Config, d: Draft): readonly Seat[] {
  const { gained, lost } = groupShifts(state, config, d);
  return [...new Set([...lost, ...gained])];
}

/** Clarity audit r4 M8: seats that hold a full group after the trade and did not before. */
export function groupGains(state: State, config: Config, d: Draft): readonly Seat[] {
  return groupShifts(state, config, d).gained;
}

function groupShifts(
  state: State,
  config: Config,
  d: Draft,
): { readonly gained: Seat[]; readonly lost: Seat[] } {
  const owner = new Map<number, number | null>(state.cells.map((c) => [c.index, c.owner]));
  const after = new Map(owner);
  for (const c of d.give.cells) after.set(c, d.to);
  for (const c of d.get.cells) after.set(c, d.from);
  const gained = new Set<Seat>();
  const lost = new Set<Seat>();
  for (const c of [...d.give.cells, ...d.get.cells]) {
    const g = groupOf(config, c);
    if (g === null) continue;
    const cells = groupCells(config, g);
    const full = (m: Map<number, number | null>): number | null => {
      const o = m.get(cells[0] ?? -1) ?? null;
      return o !== null && cells.every((i) => m.get(i) === o) ? o : null;
    };
    const before = full(owner);
    const now = full(after);
    if (before !== now) {
      if (before !== null) lost.add(before as Seat);
      if (now !== null) gained.add(now as Seat);
    }
  }
  return { gained: [...gained], lost: [...lost] };
}

/** Why accepting has to wait (ux-spec-v2 §6.7): an auction, or another seat's debt. */
export type Wait = { readonly kind: 'auction' } | { readonly kind: 'debt'; readonly debtor: Seat };

export function acceptWait(state: State, offer: Offer): Wait | null {
  if (state.interrupts.some((x) => x.kind === 'auction' || x.kind === 'liquidation')) {
    return { kind: 'auction' };
  }
  const top = state.interrupts.at(-1);
  if (top?.kind === 'debt' && top.debtor !== offer.from && top.debtor !== offer.to) {
    return { kind: 'debt', debtor: top.debtor };
  }
  return null;
}
