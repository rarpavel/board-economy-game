/** Buying, declining and rent (engine-draft v9 §4.3; spec v9 §4, §11; D4, D95). */
import type { Action } from '../types/actions.ts';
import type { CellIndex } from '../types/config.ts';
import { pushAuction } from './auction.ts';
import {
  bp,
  ceilF,
  cell,
  frac,
  fullGroup,
  groupOf,
  infraCells,
  mul,
  need,
  nominal,
  pay,
  seat,
  type Ctx,
  type DraftState,
  type Frac,
  roleDef,
  emit,
} from './core.ts';
import { needTurn } from './seat-guards.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

/**
 * Rent of an owned, unmortgaged cell. Infrastructure: by the owner's infra count, ×G1, ×logist. Property: base,
 * ×level multiplier or ×2 for a full group, ×G4/G5. One rounding up at the end (D1).
 */
export function rent(s: DraftState, c: CellIndex): number {
  const x = cell(s, c);
  const owner = x.owner;
  if (x.mortgage !== null || owner === null) return 0;
  const mod = s.globalEvent?.mod ?? null;
  const g = groupOf(s, c);
  let m: Frac;
  if (g === null) {
    const n = infraCells(s).filter((i) => s.cells[i]?.owner === owner).length;
    m = frac(s.config.infra.rentByCount[n - 1] ?? 0);
    if (mod?.kind === 'infraRentMult') m = mul(m, bp(mod.multBp));
    if (seat(s, owner).role === 'logist') {
      m = mul(m, bp(10000 + roleDef(s, 'logist').infraRentBonusBp));
    }
  } else {
    m = frac(s.config.groups[g].baseRent);
    if (x.level > 0) m = mul(m, frac(s.config.levelRentMultipliers[x.level - 1] ?? 1));
    else if (fullGroup(s, g, owner)) m = mul(m, frac(s.config.groupRentMultiplier));
    if (mod?.kind === 'propertyRentMult') m = mul(m, bp(mod.multBp));
  }
  return ceilF(m);
}

export function buy(ctx: Ctx, a: Of<'BUY'>): void {
  const { s } = ctx;
  const t = needTurn(s, a.by, ['awaitBuy']);
  const c = seat(s, a.by).position;
  need(seat(s, a.by).cash >= nominal(s, c), 'INSUFFICIENT_CASH');
  const price = nominal(s, c);
  pay(s, a.by, null, price, 'purchase');
  cell(s, c).owner = a.by;
  emit(s, { type: 'PROPERTY_BOUGHT', payload: { seat: a.by, cell: c, price } });
  t.phase = 'postRoll';
}

export function declineBuy(ctx: Ctx, a: Of<'DECLINE_BUY'>): void {
  const { s } = ctx;
  const t = needTurn(s, a.by, ['awaitBuy']);
  t.phase = 'postRoll';
  pushAuction(s, seat(s, a.by).position, 'declined');
}
