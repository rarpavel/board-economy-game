/**
 * Property management and debt for the grey client (ux-spec-v2 §6.8–6.9, #54). Mirrors the engine's prices and
 * checks (engine rules/build.ts, core.ts liquidationValue, debt.ts) so the card can show sums and grey out what the
 * room would reject; the room stays the judge.
 */
import type { Config, State } from '../board/model.ts';

type Seat = State['seats'][number]['seat'];
export type GroupId = keyof Config['groups'];
type Cell = State['cells'][number];

const BP = 10000n;

/** ceil(a × Π bp / 10000^k) in exact integers (engine frac/mul/ceilF). */
function ceilProduct(a: number, bps: readonly number[]): number {
  const num = bps.reduce((n, b) => n * BigInt(b), BigInt(a));
  const den = bps.reduce((d) => d * BP, 1n);
  return Number((num + den - 1n) / den);
}

function floorBp(a: number, bp: number): number {
  return Math.floor((a * bp) / 10000);
}

export function groupOf(config: Config, cell: number): GroupId | null {
  const def = config.board[cell];
  return def?.kind === 'property' ? def.group : null;
}

export function groupCells(config: Config, group: GroupId): number[] {
  return config.board.flatMap((d, i) => (d.kind === 'property' && d.group === group ? [i] : []));
}

function nominal(config: Config, cell: number): number {
  const g = groupOf(config, cell);
  if (g !== null) return config.groups[g]?.price ?? 0;
  return config.board[cell]?.kind === 'infra' ? config.infra.price : 0;
}

function seatOf(state: State, seat: Seat): State['seats'][number] | undefined {
  return state.seats.find((s) => s.seat === seat);
}

function tokenDiscountBp(config: Config): number {
  for (const c of config.deck) {
    if (c.effect.type === 'nextUpgradeDiscount') return c.effect.discountBp;
  }
  return 0;
}

/** Price of one level (D100, D226, D256): builder × G2 × one of «Ярмарок»/«Толока», never below the floor. */
export function upgradePrice(
  state: State,
  config: Config,
  seat: Seat,
  group: GroupId,
  fair: boolean,
  token: boolean,
): number {
  const lp = config.groups[group]?.levelPrice ?? 0;
  const bps: number[] = [];
  const builder = config.roles.builder;
  if (seatOf(state, seat)?.role === 'builder' && builder.id === 'builder') {
    bps.push(10000 - builder.upgradeDiscountBp);
  }
  const mod = state.globalEvent?.mod;
  if (mod?.kind === 'upgradePriceMult') bps.push(mod.multBp);
  if (fair) bps.push(10000 - config.fairUpgradeDiscountBp);
  if (token) bps.push(10000 - tokenDiscountBp(config));
  return Math.max(ceilProduct(lp, [config.upgradePriceFloorBp]), ceilProduct(lp, bps));
}

/** Total of a basket (D57): cells in index order, «Ярмарок» first, then the «Толока» token. */
export function basketTotal(
  state: State,
  config: Config,
  seat: Seat,
  cells: readonly number[],
): number {
  const p = seatOf(state, seat);
  let fair = p?.fairDiscountThisTurn ?? false;
  let token = p?.upgradeDiscountToken === 1;
  let total = 0;
  for (const c of [...cells].sort((x, y) => x - y)) {
    const g = groupOf(config, c);
    if (g === null) continue;
    const useFair = fair;
    const useToken = !useFair && token;
    total += upgradePrice(state, config, seat, g, useFair, useToken);
    if (useToken) token = false;
    else if (useFair) fair = false;
  }
  return total;
}

/** What the builder role saves on a basket, for the «{role.name}: −{amount}» line. */
export function builderSaving(
  state: State,
  config: Config,
  seat: Seat,
  cells: readonly number[],
): number {
  if (seatOf(state, seat)?.role !== 'builder') return 0;
  const asNobody: State = {
    ...state,
    seats: state.seats.map((s) => (s.seat === seat ? { ...s, role: null } : s)),
  };
  return basketTotal(asNobody, config, seat, cells) - basketTotal(state, config, seat, cells);
}

export type BuildBlock =
  | { readonly kind: 'max' }
  | { readonly kind: 'mortgage' }
  | { readonly kind: 'cooldown'; readonly turns: number };

export interface BuildRow {
  readonly cell: number;
  readonly level: number;
  readonly block: BuildBlock | null;
}

export interface BuildGroup {
  readonly group: GroupId;
  readonly rows: readonly BuildRow[];
}

/** Groups the seat owns in full, with what stops each cell from taking a level now (D24, D56). */
export function buildGroups(state: State, config: Config, seat: Seat): BuildGroup[] {
  const live = state.seats.filter((s) => s.status === 'active').length;
  const out: BuildGroup[] = [];
  for (const group of Object.keys(config.groups) as GroupId[]) {
    const cells = groupCells(config, group);
    const states = cells.map((c) => state.cells[c]).filter((x): x is Cell => x !== undefined);
    if (states.length === 0 || states.some((x) => x.owner !== seat)) continue;
    const mortgaged = states.some((x) => x.mortgage !== null);
    out.push({
      group,
      rows: states.map((x) => {
        let block: BuildBlock | null = null;
        if (x.level >= 3) block = { kind: 'max' };
        else if (mortgaged) block = { kind: 'mortgage' };
        else if (x.builtAtGlobalTurn !== null) {
          const wait = x.builtAtGlobalTurn + live - state.globalTurn;
          if (wait > 0) block = { kind: 'cooldown', turns: wait };
        }
        return { cell: x.index, level: x.level, block };
      }),
    });
  }
  return out;
}

/** Clarity audit r3 M6: the seat has full groups and every cell of them is at the top level (nothing left to build). */
export function allLevelsMax(state: State, config: Config, seat: Seat): boolean {
  const groups = buildGroups(state, config, seat);
  return groups.length > 0 && groups.every((g) => g.rows.every((r) => r.block?.kind === 'max'));
}

/** Whether any cell of the seat's full groups can take a level now (re-audit r3 UI 3 M2: «Ярмарок» opens nothing else). */
export function canBuildNow(state: State, config: Config, seat: Seat): boolean {
  return buildGroups(state, config, seat).some((g) => g.rows.some((r) => r.block === null));
}

/**
 * Re-audit r5 u2 L3: why the room waits for «Завершити хід» instead of ending the turn by itself (D114, D266 — the same
 * two actions the room checks): a level can be built, or a mortgage redeemed with the cash on hand.
 */
export function endTurnReason(state: State, config: Config, seat: Seat): 'build' | 'redeem' | null {
  if (canBuildNow(state, config, seat)) return 'build';
  const cash = seatOf(state, seat)?.cash ?? 0;
  const redeem = state.cells.some(
    (c, i) => c.owner === seat && c.mortgage != null && redeemCost(state, config, i) <= cash,
  );
  return redeem ? 'redeem' : null;
}

/** Cash from mortgaging a cell (50%, financier 60%, rounded down). */
export function mortgageValue(state: State, config: Config, seat: Seat, cell: number): number {
  const fin = config.roles.financier;
  const bp =
    seatOf(state, seat)?.role === 'financier' && fin.id === 'financier'
      ? fin.mortgageBp
      : config.mortgageBp;
  return floorBp(nominal(config, cell), bp);
}

export function redeemCost(state: State, config: Config, cell: number): number {
  const x = state.cells[cell];
  if (x?.mortgage == null || x.owner === null) return 0;
  const free = seatOf(state, x.owner)?.role === 'financier' || x.mortgage.feePaid;
  const fee = free ? 0 : ceilProduct(nominal(config, cell), [config.redeemFeeBp]);
  return x.mortgage.principal + fee;
}

/**
 * Clarity audit r1 M2: what redeeming would cost if the seat mortgaged `cell` now (the principal plus the fee, none for
 * the Financier), so the button says it before the tap.
 */
export function redeemAfterMortgage(
  state: State,
  config: Config,
  seat: Seat,
  cell: number,
): number {
  const free = seatOf(state, seat)?.role === 'financier';
  const fee = free ? 0 : ceilProduct(nominal(config, cell), [config.redeemFeeBp]);
  return mortgageValue(state, config, seat, cell) + fee;
}

export function upgradeSaleValue(config: Config, group: GroupId): number {
  return floorBp(config.groups[group]?.levelPrice ?? 0, config.upgradeSaleBp);
}

/** Cash the seat could raise by selling every level and mortgaging every free holding (§4.8). */
export function liquidationValue(state: State, config: Config, seat: Seat): number {
  let v = seatOf(state, seat)?.cash ?? 0;
  for (const x of state.cells) {
    if (x.owner !== seat || nominal(config, x.index) === 0) continue;
    const g = groupOf(config, x.index);
    if (g !== null) v += x.level * upgradeSaleValue(config, g);
    if (x.mortgage === null) v += mortgageValue(state, config, seat, x.index);
  }
  return v;
}

export interface Holding {
  readonly cell: number;
  readonly level: number;
  readonly mortgaged: boolean;
  /** Cash from mortgaging, when allowed now (no levels, not mortgaged). */
  readonly mortgage: number | null;
  /** Cost to redeem, when mortgaged. */
  readonly redeem: number | null;
  /** Cash from selling one level, when it has one. */
  readonly sell: number | null;
}

/** «Моє майно»: every holding of the seat with what it can do with it. */
export function holdings(state: State, config: Config, seat: Seat): Holding[] {
  return state.cells
    .filter((x) => x.owner === seat && nominal(config, x.index) > 0)
    .map((x) => {
      const g = groupOf(config, x.index);
      return {
        cell: x.index,
        level: x.level,
        mortgaged: x.mortgage !== null,
        mortgage:
          x.mortgage === null && x.level === 0 ? mortgageValue(state, config, seat, x.index) : null,
        redeem: x.mortgage !== null ? redeemCost(state, config, x.index) : null,
        sell: g !== null && x.level > 0 ? upgradeSaleValue(config, g) : null,
      };
    });
}

export type Debt = Extract<State['interrupts'][number], { kind: 'debt' }>;

/** The debt the room is waiting on now: the top of the interrupt stack. */
export function activeDebt(state: State): Debt | null {
  const top = state.interrupts.at(-1);
  return top?.kind === 'debt' ? top : null;
}

/** What the seat may do with its property now (engine needManage). */
export type Manage = 'all' | 'debt' | 'none';

export function manageMode(state: State, seat: Seat): Manage {
  if (state.status !== 'playing') return 'none';
  if (seatOf(state, seat)?.status !== 'active') return 'none';
  if (state.cardChoice?.seat === seat) return 'none';
  const top = state.interrupts.at(-1);
  if (top === undefined) return 'all';
  return top.kind === 'debt' && top.debtor === seat ? 'debt' : 'none';
}

/** One step the first game's debt card recommends (#95 decision 3, D61). */
export type DebtStep =
  | { readonly kind: 'mortgage'; readonly cell: number }
  | { readonly kind: 'sell'; readonly cell: number };

function fullGroup(state: State, config: Config, seat: Seat, group: GroupId): boolean {
  return groupCells(config, group).every((c) => state.cells[c]?.owner === seat);
}

/**
 * #95 decision 3: mortgage a holding without levels outside a full group (cheapest first) → mortgage one in a full
 * group without levels → sell one level (highest level first) → mortgage the rest. Null when nothing is left.
 */
export function recommendDebtStep(state: State, config: Config, seat: Seat): DebtStep | null {
  const own = holdings(state, config, seat);
  const byValue = (a: Holding, b: Holding): number =>
    (a.mortgage ?? 0) - (b.mortgage ?? 0) || a.cell - b.cell;
  const inFull = (h: Holding): boolean => {
    const g = groupOf(config, h.cell);
    return g !== null && fullGroup(state, config, seat, g);
  };
  const free = own.filter((h) => h.mortgage !== null).sort(byValue);
  const loose = free.find((h) => !inFull(h));
  if (loose !== undefined) return { kind: 'mortgage', cell: loose.cell };
  const grouped = free.find(inFull);
  if (grouped !== undefined) return { kind: 'mortgage', cell: grouped.cell };
  const sell = own
    .filter((h) => h.sell !== null)
    .sort((a, b) => b.level - a.level || (b.sell ?? 0) - (a.sell ?? 0) || a.cell - b.cell)[0];
  if (sell !== undefined) return { kind: 'sell', cell: sell.cell };
  return null;
}

/** What the board highlights for the open management view (island plan I-A1); null when nothing is open. */
export interface ActionHighlights {
  readonly mode: 'build' | 'debt';
  readonly cells: readonly number[];
  readonly plus?: readonly number[];
}

/**
 * Island plan I-A1: with the build basket open, the cells that can take a level now (and the basket as «+1»); in the
 * seat's own debt, the holdings that can still raise cash (mortgage or a level sale). The same checks grey the
 * buttons of the panel, so the board and the list never disagree.
 */
export function actionHighlights(
  state: State,
  config: Config,
  seat: Seat,
  view: { readonly build: boolean; readonly basket: readonly number[] },
): ActionHighlights | null {
  const mode = manageMode(state, seat);
  if (mode === 'debt') {
    const cells = holdings(state, config, seat)
      .filter((h) => h.mortgage !== null || h.sell !== null)
      .map((h) => h.cell);
    return { mode: 'debt', cells };
  }
  if (mode === 'all' && view.build) {
    const cells = buildGroups(state, config, seat).flatMap((g) =>
      g.rows.filter((r) => r.block === null).map((r) => r.cell),
    );
    return { mode: 'build', cells, plus: view.basket };
  }
  return null;
}
