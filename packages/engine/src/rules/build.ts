/**
 * Upgrades, the build basket, selling upgrades, mortgage and redemption (engine-draft v9 §4.5; spec v9 §5, §11;
 * D56, D57, D100, D103, D226, D256).
 */
import type { Action } from '../types/actions.ts';
import type { CellIndex, GroupId, SeatId } from '../types/config.ts';
import {
  bp,
  ceilF,
  cell,
  floorF,
  frac,
  fullGroup,
  groupCells,
  groupOf,
  isOwnable,
  levelPrice,
  live,
  mortgageBp,
  mul,
  need,
  nominal,
  pay,
  redeemCost,
  roleOf,
  seat,
  top,
  upgradeSaleValue,
  type Ctx,
  type DraftState,
  roleDef,
  bankPays,
  emit,
} from './core.ts';
import { needSeat } from './seat-guards.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

/** «Сусідська толока» (#8) discount. */
function tokenDiscountBp(s: DraftState): number {
  for (const c of s.config.deck) {
    if (c.effect.type === 'nextUpgradeDiscount') return c.effect.discountBp;
  }
  return 0;
}

/**
 * Price of one level: level price × builder × G2 × one discount («Ярмарок» or «Толока», D226, D256), rounded up,
 * never below the 50% floor (D100).
 */
export function upgradePrice(
  s: DraftState,
  i: SeatId,
  g: GroupId,
  fair: boolean,
  token: boolean,
): number {
  const lp = levelPrice(s, g);
  let m = frac(lp);
  if (roleOf(s, i) === 'builder') m = mul(m, bp(10000 - roleDef(s, 'builder').upgradeDiscountBp));
  const mod = s.globalEvent?.mod;
  if (mod?.kind === 'upgradePriceMult') m = mul(m, bp(mod.multBp));
  if (fair) m = mul(m, bp(10000 - s.config.fairUpgradeDiscountBp));
  if (token) m = mul(m, bp(10000 - tokenDiscountBp(s)));
  return Math.max(ceilF(mul(frac(lp), bp(s.config.upgradePriceFloorBp))), ceilF(m));
}

/** Property management is allowed outside interrupts; in its own debt only selling and mortgaging (§4.8). */
function needManage(s: DraftState, by: SeatId, type: Action['type']): SeatId {
  const i = needSeat(s, by);
  const t = top(s);
  if (t !== null) {
    need(t.kind === 'debt' && t.debtor === i, 'BLOCKED_BY_INTERRUPT');
    need(type === 'SELL_UPGRADE' || type === 'MORTGAGE', 'DEBT_ACTION_NOT_ALLOWED');
  }
  // D109: not while choosing a card option.
  need(!(s.cardChoice !== null && s.cardChoice.seat === i), 'WRONG_PHASE');
  return i;
}

function propertyGroup(s: DraftState, c: CellIndex): GroupId | null {
  return isOwnable(s, c) ? groupOf(s, c) : null;
}

function buildCheck(s: DraftState, i: SeatId, c: CellIndex): GroupId {
  const g = propertyGroup(s, c);
  need(g !== null && cell(s, c).owner === i, 'NOT_OWNER');
  need(fullGroup(s, g, i), 'GROUP_INCOMPLETE');
  need(!groupCells(s, g).some((x) => cell(s, x).mortgage !== null), 'GROUP_HAS_MORTGAGE');
  const x = cell(s, c);
  need(x.level < 3, 'MAX_LEVEL');
  // D56, D112: the next level after N turns, N = seats still in the match.
  need(
    x.builtAtGlobalTurn === null || s.globalTurn - x.builtAtGlobalTurn >= live(s).length,
    'LEVEL_COOLDOWN',
  );
  return g;
}

function raise(s: DraftState, i: SeatId, c: CellIndex): void {
  const x = cell(s, c);
  x.level = (x.level + 1) as 1 | 2 | 3;
  x.builtAtGlobalTurn = s.globalTurn;
  emit(s, { type: 'UPGRADE_BUILT', payload: { seat: i, cell: c, level: x.level } });
}

export function build(ctx: Ctx, a: Of<'BUILD'>): void {
  const { s } = ctx;
  const i = needManage(s, a.by, a.type);
  const g = buildCheck(s, i, a.cell);
  const p = seat(s, i);
  // D226: one discount per level, «Ярмарок» first; the token stays for later.
  const useFair = p.fairDiscountThisTurn;
  const useToken = !useFair && p.upgradeDiscountToken === 1;
  const price = upgradePrice(s, i, g, useFair, useToken);
  need(p.cash >= price, 'INSUFFICIENT_CASH');
  pay(s, i, null, price, 'build');
  if (useFair) p.fairDiscountThisTurn = false;
  if (useToken) p.upgradeDiscountToken = 0;
  raise(s, i, a.cell);
}

/** D57: all or nothing, cells in index order, discounts applied in that order («Ярмарок» first, D256). */
export function buildBasket(ctx: Ctx, a: Of<'BUILD_BASKET'>): void {
  const { s } = ctx;
  const i = needManage(s, a.by, a.type);
  const p = seat(s, i);
  const cells = [...a.cells].sort((x, y) => x - y);
  need(cells.length > 0 && new Set(cells).size === cells.length, 'WRONG_PHASE');
  const groups = cells.map((c) => buildCheck(s, i, c));
  let token = p.upgradeDiscountToken === 1;
  let fair = p.fairDiscountThisTurn;
  let total = 0;
  groups.forEach((g) => {
    const useFair = fair;
    const useToken = !useFair && token;
    total += upgradePrice(s, i, g, useFair, useToken);
    if (useToken) token = false;
    else if (useFair) fair = false;
  });
  need(p.cash >= total, 'INSUFFICIENT_CASH');
  pay(s, i, null, total, 'build');
  p.upgradeDiscountToken = token ? 1 : 0;
  p.fairDiscountThisTurn = fair;
  for (const c of cells) raise(s, i, c);
}

export function sellUpgrade(s: DraftState, i: SeatId, c: CellIndex): void {
  const g = groupOf(s, c);
  if (g === null) throw new Error('invariant: upgrade outside a group');
  const x = cell(s, c);
  x.level = (x.level - 1) as 0 | 1 | 2;
  emit(s, { type: 'UPGRADE_SOLD', payload: { seat: i, cell: c, level: x.level } });
  bankPays(s, i, upgradeSaleValue(s, g), 'sellUpgrade');
}

export function sellUpgradeAction(ctx: Ctx, a: Of<'SELL_UPGRADE'>): void {
  const { s } = ctx;
  const i = needManage(s, a.by, a.type);
  need(propertyGroup(s, a.cell) !== null && cell(s, a.cell).owner === i, 'NOT_OWNER');
  need(cell(s, a.cell).level > 0, 'MAX_LEVEL');
  sellUpgrade(s, i, a.cell);
}

/** Mortgage pays 50% of the nominal (financier 60%), rounded down. */
export function mortgageCell(s: DraftState, i: SeatId, c: CellIndex): void {
  const principal = floorF(mul(frac(nominal(s, c)), bp(mortgageBp(s, i))));
  cell(s, c).mortgage = { principal, feePaid: false };
  emit(s, { type: 'MORTGAGED', payload: { seat: i, cell: c } });
  bankPays(s, i, principal, 'mortgage');
}

export function mortgage(ctx: Ctx, a: Of<'MORTGAGE'>): void {
  const { s } = ctx;
  const i = needManage(s, a.by, a.type);
  need(isOwnable(s, a.cell) && cell(s, a.cell).owner === i, 'NOT_OWNER');
  need(cell(s, a.cell).level === 0, 'HAS_UPGRADES');
  need(cell(s, a.cell).mortgage === null, 'ALREADY_MORTGAGED');
  mortgageCell(s, i, a.cell);
}

export function redeem(ctx: Ctx, a: Of<'REDEEM'>): void {
  const { s } = ctx;
  const i = needManage(s, a.by, a.type);
  const x = s.cells[a.cell];
  need(x !== undefined && isOwnable(s, a.cell) && x.owner === i, 'NOT_OWNER');
  need(x.mortgage !== null, 'NOT_MORTGAGED');
  const cost = redeemCost(s, a.cell, i);
  need(seat(s, i).cash >= cost, 'INSUFFICIENT_CASH');
  pay(s, i, null, cost, 'redeem');
  x.mortgage = null;
  emit(s, { type: 'REDEEMED', payload: { seat: i, cell: a.cell } });
}
