/**
 * Shared machinery of the rule modules: the mutable draft the reducer works on, rejections, board lookups,
 * exact integer arithmetic and money movement (engine-draft v9 §0, §4; spec v9 §11, D1).
 *
 * The reducer clones the state, a handler mutates the clone and either finishes or throws `Rejection`; a rejection
 * discards the clone, so the caller's state never changes (§0).
 */
import type { Spare } from '../types/actions.ts';
import type {
  CardId,
  CellDef,
  CellIndex,
  GroupId,
  Money,
  RoleDef,
  RoleId,
  RulesetConfig,
  SeatId,
} from '../types/config.ts';
import type { DomainEvent, MoneyCause } from '../types/events.ts';
import type { RejectCode } from '../types/result.ts';
import type { Creditor, Interrupt, MatchState, ResumeToken } from '../types/state.ts';

/** Deeply writable copy of a state type; arrays (and tuples) become plain arrays. */
export type Draft<T> = T extends readonly (infer U)[]
  ? Draft<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Draft<T[K]> }
    : T;

export type DraftState = Omit<Draft<MatchState>, 'config'> & { readonly config: RulesetConfig };
export type DraftInterrupt = Draft<Interrupt>;
export type DraftAuction = Extract<DraftInterrupt, { kind: 'auction' }>;
export type DraftDebt = Extract<DraftInterrupt, { kind: 'debt' }>;
export type DraftLiquidation = Extract<DraftInterrupt, { kind: 'liquidation' }>;

/** Thrown inside a handler; the reducer turns it into `{ ok: false, error }`. */
export class Rejection extends Error {
  readonly code: RejectCode;
  constructor(code: RejectCode) {
    super(code);
    this.code = code;
  }
}

export function need(cond: unknown, code: RejectCode): asserts cond {
  if (!cond) throw new Rejection(code);
}

/** One action in progress: the draft plus the action's spare randomness (D108, D230). */
export interface Ctx {
  readonly s: DraftState;
  /** Spare of the current action; null when the action carries none. */
  readonly spare: Spare | null;
  /** Index of the next unused spare die ("Poputka" #13). */
  spareDie: number;
}

// ---- board ----

export const START_CELL = 0;

export function cellDef(s: DraftState, c: CellIndex): CellDef {
  const d = s.config.board[c];
  if (d === undefined) throw new Rejection('NOT_OWNER');
  return d;
}

export function groupOf(s: DraftState, c: CellIndex): GroupId | null {
  const d = s.config.board[c];
  return d?.kind === 'property' ? d.group : null;
}

export function isOwnable(s: DraftState, c: CellIndex): boolean {
  const d = s.config.board[c];
  return d?.kind === 'property' || d?.kind === 'infra';
}

export function groupCells(s: DraftState, g: GroupId): CellIndex[] {
  const out: CellIndex[] = [];
  s.config.board.forEach((d, i) => {
    if (d.kind === 'property' && d.group === g) out.push(i);
  });
  return out;
}

export function infraCells(s: DraftState): CellIndex[] {
  const out: CellIndex[] = [];
  s.config.board.forEach((d, i) => {
    if (d.kind === 'infra') out.push(i);
  });
  return out;
}

export function nominal(s: DraftState, c: CellIndex): Money {
  const g = groupOf(s, c);
  return g === null ? s.config.infra.price : s.config.groups[g].price;
}

export function levelPrice(s: DraftState, g: GroupId): Money {
  return s.config.groups[g].levelPrice;
}

/** Ownable cells of a seat in index order. */
export function owned(s: DraftState, seat: SeatId): CellIndex[] {
  return s.cells.filter((c) => c.owner === seat && isOwnable(s, c.index)).map((c) => c.index);
}

export function fullGroup(s: DraftState, g: GroupId, seat: SeatId): boolean {
  return groupCells(s, g).every((c) => s.cells[c]?.owner === seat);
}

export function groupHasLevels(s: DraftState, g: GroupId): boolean {
  return groupCells(s, g).some((c) => (s.cells[c]?.level ?? 0) > 0);
}

// ---- seats ----

export function seat(s: DraftState, i: SeatId): DraftState['seats'][number] {
  const p = s.seats[i];
  if (p === undefined) throw new Rejection('NOT_ELIGIBLE');
  return p;
}

export function cell(s: DraftState, c: CellIndex): DraftState['cells'][number] {
  const x = s.cells[c];
  if (x === undefined) throw new Rejection('NOT_OWNER');
  return x;
}

export function roleOf(s: DraftState, i: SeatId): RoleId | null {
  return seat(s, i).role;
}

export function seatIds(s: DraftState): SeatId[] {
  return s.seats.map((p) => p.seat);
}

/**
 * Seats still in the match: not bankrupt and not surrendered (D255). Turn order, bids, trades, the level cooldown
 * (D56), the end of the match and global payouts count only these.
 */
export function live(s: DraftState): SeatId[] {
  return s.seats.filter((p) => p.status === 'active').map((p) => p.seat);
}

/**
 * A surrendered seat whose lots still wait in pendingSurrenders (D225) still holds its property and can be a
 * creditor of record; once its lots are released it counts as gone, like a bankrupt seat.
 */
export function holdsAssets(s: DraftState, i: SeatId): boolean {
  const p = seat(s, i);
  return p.status === 'active' || (p.status === 'surrendered' && s.pendingSurrenders.includes(i));
}

/** Bankrupt, or surrendered with its lots already released. */
export function isGone(s: DraftState, i: SeatId): boolean {
  return !holdsAssets(s, i);
}

export function top(s: DraftState): DraftInterrupt | null {
  return s.interrupts[s.interrupts.length - 1] ?? null;
}

// ---- exact arithmetic (D1: integer money; fractions only inside a formula, rounded once) ----

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) [x, y] = [y, x % y];
  return x;
}

/** A non-negative rational number n / d, kept reduced so products stay small. */
export interface Frac {
  readonly n: number;
  readonly d: number;
}

export function frac(n: number, d = 1): Frac {
  const g = gcd(n, d) || 1;
  return { n: n / g, d: d / g };
}

export function mul(a: Frac, b: Frac): Frac {
  const g1 = gcd(a.n, b.d) || 1;
  const g2 = gcd(b.n, a.d) || 1;
  return frac((a.n / g1) * (b.n / g2), (a.d / g2) * (b.d / g1));
}

/** Basis points as a fraction: 12 500 -> 5/4. */
export function bp(x: number): Frac {
  return frac(x, 10000);
}

export function floorF(x: Frac): number {
  return (x.n - (x.n % x.d)) / x.d;
}

export function ceilF(x: Frac): number {
  return x.n % x.d === 0 ? x.n / x.d : floorF(x) + 1;
}

/** ceil(a / b) for integers. */
export function ceilDiv(a: number, b: number): number {
  return ceilF(frac(a, b));
}

/** floor(a / b) for integers. */
export function floorDiv(a: number, b: number): number {
  return floorF(frac(a, b));
}

// ---- money (D1: player-to-player keeps the sum; only the bank changes it) ----

/**
 * What one action did besides the new state, per draft: the domain events in order (§0, D84) and the net money the
 * bank paid out (invariant 1, §6; only test harnesses read it). A WeakMap keeps both out of the state.
 */
export interface ActionTrace {
  paidOut: Money;
  readonly events: DomainEvent[];
}
const traces = new WeakMap<DraftState, ActionTrace>();

export function traceAction(s: DraftState): ActionTrace {
  const t: ActionTrace = { paidOut: 0, events: [] };
  traces.set(s, t);
  return t;
}

export function emit(s: DraftState, e: DomainEvent): void {
  traces.get(s)?.events.push(e);
}

function bankFlow(s: DraftState, paidOut: Money): void {
  const t = traces.get(s);
  if (t !== undefined) t.paidOut += paidOut;
}

export function bankPays(s: DraftState, i: SeatId, amount: Money, cause: MoneyCause): void {
  seat(s, i).cash += amount;
  bankFlow(s, amount);
  if (amount > 0) emit(s, { type: 'MONEY', payload: { from: null, to: i, amount, cause } });
}

/** `to` null = the bank. The payer must have the cash (callers check or open a debt). */
export function pay(
  s: DraftState,
  from: SeatId,
  to: SeatId | null,
  amount: Money,
  cause: MoneyCause,
): void {
  const p = seat(s, from);
  if (p.cash < amount) throw new Error(`invariant: seat ${from} pays ${amount} with ${p.cash}`);
  p.cash -= amount;
  if (to !== null) seat(s, to).cash += amount;
  else bankFlow(s, -amount);
  if (amount > 0) emit(s, { type: 'MONEY', payload: { from, to, amount, cause } });
}

export function creditorSeat(c: Draft<Creditor>): SeatId | null {
  return c.kind === 'player' ? c.seat : null;
}

export function toCreditor(seatOrBank: SeatId | null): Draft<Creditor> {
  return seatOrBank === null ? { kind: 'bank' } : { kind: 'player', seat: seatOrBank };
}

/**
 * Pay now if the cash covers it; otherwise open a DEBT interrupt (§4.8) and return false. `resume` says how the
 * turn continues once the debt is paid.
 */
export function charge(
  s: DraftState,
  i: SeatId,
  creditor: SeatId | null,
  amount: Money,
  cause: DraftDebt['cause'],
  resume: ResumeToken,
): boolean {
  if (seat(s, i).cash >= amount) {
    pay(s, i, creditor, amount, cause);
    return true;
  }
  emit(s, { type: 'DEBT_OPENED', payload: { debtor: i, creditor, amount, cause } });
  s.interrupts.push({
    kind: 'debt',
    debtor: i,
    creditor: toCreditor(creditor),
    amount,
    cause,
    resume: { ...resume },
  });
  return false;
}

// ---- values (spec §10 capital, §4.8 liquidation value) ----

/** Redeem cost: principal + 10% fee unless the owner is the financier or the fee was paid on transfer (D103). */
export function redeemCost(s: DraftState, c: CellIndex, owner: SeatId): Money {
  const m = cell(s, c).mortgage;
  if (m === null) return 0;
  const free = roleOf(s, owner) === 'financier' || m.feePaid;
  const fee = free ? 0 : ceilF(mul(frac(nominal(s, c)), bp(s.config.redeemFeeBp)));
  return m.principal + fee;
}

/** Value of a cell for capital, trades and auctions: nominal, minus the redeem cost when mortgaged. */
export function cellValue(s: DraftState, c: CellIndex): Money {
  const x = cell(s, c);
  if (x.mortgage !== null && x.owner !== null) return nominal(s, c) - redeemCost(s, c, x.owner);
  return nominal(s, c);
}

export function upgradeSaleValue(s: DraftState, g: GroupId): Money {
  return floorF(mul(frac(levelPrice(s, g)), bp(s.config.upgradeSaleBp)));
}

export function capital(s: DraftState, i: SeatId): Money {
  const p = seat(s, i);
  let v = p.cash + p.jailPasses * s.config.jailFine;
  for (const c of owned(s, i)) {
    v += cellValue(s, c);
    const g = groupOf(s, c);
    if (g !== null) v += cell(s, c).level * upgradeSaleValue(s, g);
  }
  return v;
}

export function mortgageBp(s: DraftState, i: SeatId): number {
  return roleOf(s, i) === 'financier' ? roleDef(s, 'financier').mortgageBp : s.config.mortgageBp;
}

/** Cash a seat could raise by selling every upgrade and mortgaging every free property (§4.8). */
export function liquidationValue(s: DraftState, i: SeatId): Money {
  const p = seat(s, i);
  let v = p.cash;
  for (const c of owned(s, i)) {
    const x = cell(s, c);
    const g = groupOf(s, c);
    if (g !== null) v += x.level * upgradeSaleValue(s, g);
    if (x.mortgage === null) v += floorF(mul(frac(nominal(s, c)), bp(mortgageBp(s, i))));
  }
  return v;
}

/** R = min(2, 1 + (round − 1) / 10) as tenths (spec §8). */
export function roundFactor(s: DraftState): Frac {
  return frac(Math.min(20, 10 + s.round - 1), 10);
}

export function cardById(s: DraftState, id: CardId): RulesetConfig['deck'][number] {
  const c = s.config.deck.find((x) => x.id === id);
  if (c === undefined) throw new Error(`unknown card ${id}`);
  return c;
}

/** The role's config entry, narrowed by id. */
export function roleDef<R extends RoleId>(s: DraftState, id: R): Extract<RoleDef, { id: R }> {
  return s.config.roles[id] as Extract<RoleDef, { id: R }>;
}

/** Removes every offer the predicate matches (trades are a record keyed by offer id). */
/**
 * Removes the offers `drop` selects. With `reason`, each removed offer also gets a TRADE_CLOSED event (offers that
 * close as a side effect); offers closed by their own action emit that action's event instead.
 */
export function closeOffers(
  s: DraftState,
  drop: (o: DraftState['trades'][number]) => boolean,
  reason?: 'conflict' | 'seatLeft',
): void {
  const keep: DraftState['trades'] = {};
  for (const [k, o] of Object.entries(s.trades)) {
    if (!drop(o)) keep[Number(k)] = o;
    else if (reason !== undefined) {
      emit(s, { type: 'TRADE_CLOSED', payload: { offerId: o.id, from: o.from, to: o.to, reason } });
    }
  }
  s.trades = keep;
}
