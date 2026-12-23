/**
 * «Чому так сталося» (#95 decision 7, D68, texts-v1 §4.7): three lines for a bankruptcy in the first game, built on
 * the client. The snapshot is taken when the seat's own debt opens; the biggest rent comes from the match's events.
 */
import type { WireEvent } from '@rollisle/protocol';
import type { Config, State } from '../board/model.ts';
import { groupCells, groupOf, liquidationValue } from './manage.ts';

type Seat = State['seats'][number]['seat'];

/** ceil(a × Π bp / 10000^k) in exact integers, like the engine's one rounding at the end (D1). */
function ceilBp(a: number, bps: readonly number[]): number {
  const num = bps.reduce((n, b) => n * BigInt(b), BigInt(a));
  const den = bps.reduce((d) => d * 10000n, 1n);
  return Number((num + den - 1n) / den);
}

/** Rent of one cell now (mirror of engine rules/property.ts `rent`): 0 when free or mortgaged. */
export function cellRent(state: State, config: Config, cell: number): number {
  const x = state.cells[cell];
  const owner = x?.owner ?? null;
  if (x === undefined || owner === null || x.mortgage !== null) return 0;
  const mod = state.globalEvent?.mod ?? null;
  const g = groupOf(config, cell);
  if (g === null) {
    if (config.board[cell]?.kind !== 'infra') return 0;
    const n = config.board.filter(
      (d, i) => d.kind === 'infra' && state.cells[i]?.owner === owner,
    ).length;
    const bps: number[] = [];
    if (mod?.kind === 'infraRentMult') bps.push(mod.multBp);
    const logist = config.roles.logist;
    const role = state.seats.find((s) => s.seat === owner)?.role ?? null;
    if (role === 'logist' && logist.id === 'logist') bps.push(10000 + logist.infraRentBonusBp);
    return ceilBp(config.infra.rentByCount[n - 1] ?? 0, bps);
  }
  const base = config.groups[g]?.baseRent ?? 0;
  const full = groupCells(config, g).every((c) => state.cells[c]?.owner === owner);
  const mult =
    x.level > 0
      ? (config.levelRentMultipliers[x.level - 1] ?? 1)
      : full
        ? config.groupRentMultiplier
        : 1;
  return ceilBp(base * mult, mod?.kind === 'propertyRentMult' ? [mod.multBp] : []);
}

/** Parts of a rent that make it differ from the base, for the rent toast (clarity audit r1 M5). */
export type RentPart =
  | { readonly kind: 'level'; readonly level: number; readonly mult: number; readonly base: number }
  | { readonly kind: 'group'; readonly mult: number }
  | { readonly kind: 'infra'; readonly count: number }
  | { readonly kind: 'event'; readonly multBp: number }
  | { readonly kind: 'logist' };

/** Why `cell`'s rent is what it is now, by the same rules as `cellRent`; empty for a plain base rent. */
export function rentParts(state: State, config: Config, cell: number): RentPart[] {
  const x = state.cells[cell];
  const owner = x?.owner ?? null;
  if (x === undefined || owner === null || x.mortgage !== null) return [];
  const mod = state.globalEvent?.mod ?? null;
  const out: RentPart[] = [];
  const g = groupOf(config, cell);
  if (g === null) {
    if (config.board[cell]?.kind !== 'infra') return [];
    const count = config.board.filter(
      (d, i) => d.kind === 'infra' && state.cells[i]?.owner === owner,
    ).length;
    if (count > 1) out.push({ kind: 'infra', count });
    if (mod?.kind === 'infraRentMult') out.push({ kind: 'event', multBp: mod.multBp });
    const role = state.seats.find((s) => s.seat === owner)?.role ?? null;
    if (role === 'logist' && config.roles.logist.id === 'logist') out.push({ kind: 'logist' });
    return out;
  }
  const full = groupCells(config, g).every((c) => state.cells[c]?.owner === owner);
  if (x.level > 0) {
    out.push({
      kind: 'level',
      level: x.level,
      mult: config.levelRentMultipliers[x.level - 1] ?? 1,
      // Clarity check r3: readers could not check «×5 від бази» without the base number.
      base: config.groups[g]?.baseRent ?? 0,
    });
  } else if (full) {
    out.push({ kind: 'group', mult: config.groupRentMultiplier });
  }
  if (mod?.kind === 'propertyRentMult') out.push({ kind: 'event', multBp: mod.multBp });
  return out;
}

/** Rent of a property if its level were `level` (the build basket and a level sale say what changes). */
export function rentAtLevel(state: State, config: Config, cell: number, level: number): number {
  const x = state.cells[cell];
  if (x === undefined) return 0;
  const lv = Math.max(0, Math.min(3, level)) as typeof x.level;
  const cells = state.cells.map((c) => (c.index === cell ? { ...c, level: lv } : c));
  return cellRent({ ...state, cells }, config, cell);
}

/** What the seat had when its debt opened. */
export interface WhySnapshot {
  readonly cash: number;
  /** Mortgage and level sale value left (texts-v1 §4.7 line 2). */
  readonly assets: number;
  readonly fullGroup: boolean;
  /** The biggest rent another seat could charge on the board. */
  readonly maxRent: number;
}

export function whySnapshot(state: State, config: Config, me: Seat): WhySnapshot {
  const cash = state.seats.find((s) => s.seat === me)?.cash ?? 0;
  const groups = Object.keys(config.groups) as (keyof Config['groups'])[];
  return {
    cash,
    assets: Math.max(0, liquidationValue(state, config, me) - cash),
    fullGroup: groups.some((g) => groupCells(config, g).every((c) => state.cells[c]?.owner === me)),
    maxRent: Math.max(
      0,
      ...state.cells
        .filter((c) => c.owner !== null && c.owner !== me)
        .map((c) => cellRent(state, config, c.index)),
    ),
  };
}

export type WhyTip = 'group' | 'cash' | 'trade';

export interface WhyLines {
  /** The biggest rent this seat paid, with the cell it landed on and the owner; null without rent paid. */
  readonly payment: {
    readonly amount: number;
    readonly cell: number;
    readonly owner: number;
  } | null;
  readonly cash: number;
  readonly assets: number;
  readonly tip: WhyTip;
}

const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);

export function buildWhy(events: readonly WireEvent[], me: Seat, snap: WhySnapshot): WhyLines {
  let at: number | null = null;
  let payment: WhyLines['payment'] = null;
  for (const e of events) {
    const p = e.payload ?? {};
    if (e.type === 'MOVED' && p['seat'] === me) at = num(p['to']);
    if (e.type === 'MONEY' && p['cause'] === 'rent' && p['from'] === me) {
      const amount = num(p['amount']);
      const owner = num(p['to']);
      if (amount !== null && owner !== null && at !== null && amount > (payment?.amount ?? 0)) {
        payment = { amount, cell: at, owner };
      }
    }
  }
  const tip: WhyTip = !snap.fullGroup ? 'group' : snap.cash < snap.maxRent ? 'cash' : 'trade';
  return { payment, cash: snap.cash, assets: snap.assets, tip };
}
