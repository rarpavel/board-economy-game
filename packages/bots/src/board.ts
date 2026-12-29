/**
 * Read-only helpers over what a seat sees (projection + config). Integer arithmetic only, rounding as the engine
 * does (D1). Heuristics may differ from the rules; legality is always checked with `BotInput.isLegal`.
 */
import type {
  CellIndex,
  GroupId,
  Money,
  ProjectedState,
  RoleDef,
  RoleId,
  RulesetConfig,
  SeatId,
} from '@rollisle/engine';

export const GROUP_IDS: readonly GroupId[] = ['A', 'B', 'C', 'D', 'E', 'F'];

/** floor(x × bp / 10 000). */
export function bpFloor(x: number, bp: number): number {
  return Math.floor((x * bp) / 10000);
}

/** ceil(x × bp / 10 000). */
export function bpCeil(x: number, bp: number): number {
  return Math.ceil((x * bp) / 10000);
}

export function roleDef<R extends RoleId>(
  config: RulesetConfig,
  id: R,
): Extract<RoleDef, { id: R }> {
  return config.roles[id] as Extract<RoleDef, { id: R }>;
}

export function groupOf(config: RulesetConfig, c: CellIndex): GroupId | null {
  const d = config.board[c];
  return d?.kind === 'property' ? d.group : null;
}

export function isOwnable(config: RulesetConfig, c: CellIndex): boolean {
  const k = config.board[c]?.kind;
  return k === 'property' || k === 'infra';
}

/** The board never changes within a match, and every bot asks for its groups many times a decision. */
const CELLS = new WeakMap<
  RulesetConfig['board'],
  ReadonlyMap<GroupId | null, readonly CellIndex[]>
>();
const NO_CELLS: readonly CellIndex[] = [];

function cellsOf(config: RulesetConfig, g: GroupId | null): readonly CellIndex[] {
  let known = CELLS.get(config.board);
  if (known === undefined) {
    const by = new Map<GroupId | null, CellIndex[]>();
    config.board.forEach((d, i) => {
      if (d.kind !== 'property' && d.kind !== 'infra') return;
      const k = d.kind === 'property' ? d.group : null;
      by.set(k, [...(by.get(k) ?? []), i]);
    });
    known = by;
    CELLS.set(config.board, known);
  }
  return known.get(g) ?? NO_CELLS;
}

export function groupCells(config: RulesetConfig, g: GroupId): readonly CellIndex[] {
  return cellsOf(config, g);
}

export function infraCells(config: RulesetConfig): readonly CellIndex[] {
  return cellsOf(config, null);
}

export function nominal(config: RulesetConfig, c: CellIndex): Money {
  const g = groupOf(config, c);
  return g === null ? config.infra.price : config.groups[g].price;
}

/** The group with the lowest nominal; on a tie the first in board order. */
export function cheapestGroup(config: RulesetConfig): GroupId {
  let best: GroupId = GROUP_IDS[0] as GroupId;
  for (const g of GROUP_IDS) if (config.groups[g].price < config.groups[best].price) best = g;
  return best;
}

export function ownerOf(view: ProjectedState, c: CellIndex): SeatId | null {
  return view.cells[c]?.owner ?? null;
}

export function owned(view: ProjectedState, config: RulesetConfig, seat: SeatId): CellIndex[] {
  return view.cells
    .filter((x) => x.owner === seat && isOwnable(config, x.index))
    .map((x) => x.index);
}

export function cash(view: ProjectedState, seat: SeatId): Money {
  return view.seats[seat]?.cash ?? 0;
}

export function isActive(view: ProjectedState, seat: SeatId): boolean {
  return view.seats[seat]?.status === 'active';
}

export function countInGroup(
  view: ProjectedState,
  config: RulesetConfig,
  g: GroupId,
  seat: SeatId,
): number {
  return groupCells(config, g).filter((c) => ownerOf(view, c) === seat).length;
}

export function infraCount(view: ProjectedState, config: RulesetConfig, seat: SeatId): number {
  return infraCells(config).filter((c) => ownerOf(view, c) === seat).length;
}

export function fullGroup(
  view: ProjectedState,
  config: RulesetConfig,
  g: GroupId,
  seat: SeatId,
): boolean {
  return countInGroup(view, config, g, seat) === groupCells(config, g).length;
}

export function groupHasLevels(view: ProjectedState, config: RulesetConfig, g: GroupId): boolean {
  return groupCells(config, g).some((c) => (view.cells[c]?.level ?? 0) > 0);
}

/** Redeem cost: principal + 10% fee, unless the owner is the financier or the fee was paid (D103). */
export function redeemCost(view: ProjectedState, config: RulesetConfig, c: CellIndex): Money {
  const x = view.cells[c];
  if (x === undefined || x.mortgage === null || x.owner === null) return 0;
  const free = view.seats[x.owner]?.role === 'financier' || x.mortgage.feePaid;
  return x.mortgage.principal + (free ? 0 : bpCeil(nominal(config, c), config.redeemFeeBp));
}

/** Value used by capital and trades: nominal, minus the redeem cost when mortgaged. */
export function cellValue(view: ProjectedState, config: RulesetConfig, c: CellIndex): Money {
  return nominal(config, c) - redeemCost(view, config, c);
}

export function mortgageValue(
  view: ProjectedState,
  config: RulesetConfig,
  seat: SeatId,
  c: CellIndex,
): Money {
  const role = view.seats[seat]?.role;
  const b = role === 'financier' ? roleDef(config, 'financier').mortgageBp : config.mortgageBp;
  return bpFloor(nominal(config, c), b);
}

/** Price of the next level without one-off discounts (upper bound for reserve checks). */
export function upgradePrice(
  view: ProjectedState,
  config: RulesetConfig,
  seat: SeatId,
  g: GroupId,
): Money {
  let price = config.groups[g].levelPrice * 10000;
  if (view.seats[seat]?.role === 'builder') {
    price = Math.ceil((price * (10000 - roleDef(config, 'builder').upgradeDiscountBp)) / 10000);
  }
  const mod = view.globalEvent?.mod;
  if (mod?.kind === 'upgradePriceMult') price = Math.ceil((price * mod.multBp) / 10000);
  const floor = bpCeil(config.groups[g].levelPrice, config.upgradePriceFloorBp);
  return Math.max(floor, Math.ceil(price / 10000));
}

/** Rent of a property at `level` when its owner holds the full group (no global modifiers). */
export function propertyRent(config: RulesetConfig, g: GroupId, level: number): Money {
  const base = config.groups[g].baseRent;
  if (level === 0) return base * config.groupRentMultiplier;
  return base * (config.levelRentMultipliers[level - 1] ?? 1);
}

/** Cash the seat could raise by selling every upgrade and mortgaging every free property (§4.8). */
export function liquidationValue(view: ProjectedState, config: RulesetConfig, seat: SeatId): Money {
  let v = cash(view, seat);
  for (const c of owned(view, config, seat)) {
    const x = view.cells[c];
    const g = groupOf(config, c);
    if (x === undefined) continue;
    if (g !== null) v += x.level * bpFloor(config.groups[g].levelPrice, config.upgradeSaleBp);
    if (x.mortgage === null) v += mortgageValue(view, config, seat, c);
  }
  return v;
}

/** R = min(2, 1 + (round − 1) / 10) applied to an amount, rounded up like a bank payment (spec §8, D59). */
export function scaleByRound(view: ProjectedState, amount: Money): Money {
  const tenths = Math.min(20, 10 + view.round - 1);
  return Math.ceil((amount * tenths) / 10);
}

/** Capital (spec §10): cash, a jail pass at the fine, cell values and upgrades at their sale value. */
export function capital(view: ProjectedState, config: RulesetConfig, seat: SeatId): Money {
  const p = view.seats[seat];
  let v = (p?.cash ?? 0) + (p?.jailPasses ?? 0) * config.jailFine;
  for (const c of owned(view, config, seat)) {
    v += cellValue(view, config, c);
    const g = groupOf(config, c);
    if (g !== null)
      v += (view.cells[c]?.level ?? 0) * bpFloor(config.groups[g].levelPrice, config.upgradeSaleBp);
  }
  return v;
}
