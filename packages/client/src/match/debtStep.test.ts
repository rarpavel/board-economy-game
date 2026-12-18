import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { recommendDebtStep } from './manage.ts';

const config = {
  board: [
    { kind: 'start' },
    { kind: 'property', group: 'A', indexInGroup: 0 },
    { kind: 'property', group: 'A', indexInGroup: 1 },
    { kind: 'infra', infraIndex: 0 },
    { kind: 'property', group: 'B', indexInGroup: 0 },
    { kind: 'property', group: 'B', indexInGroup: 1 },
  ],
  groups: {
    A: { price: 100, baseRent: 2, levelPrice: 100 },
    B: { price: 150, baseRent: 2, levelPrice: 150 },
  },
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  deck: [{ id: 8, effect: { type: 'nextUpgradeDiscount', discountBp: 2500 } }],
  fairUpgradeDiscountBp: 2500,
  upgradePriceFloorBp: 5000,
  upgradeSaleBp: 5000,
  mortgageBp: 5000,
  redeemFeeBp: 1000,
  roles: {
    builder: { id: 'builder', upgradeDiscountBp: 1500 },
    financier: { id: 'financier', mortgageBp: 6000, redeemFeeBp: 0 },
  },
} as unknown as Config;

type Cell = State['cells'][number];
const cell = (index: number, over: Partial<Cell> = {}): Cell =>
  ({ index, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null, ...over }) as Cell;
const seat = (s: number, over: Record<string, unknown> = {}) => ({
  seat: s,
  cash: 1000,
  role: null,
  status: 'active',
  fairDiscountThisTurn: false,
  upgradeDiscountToken: 0,
  ...over,
});

function state(over: Record<string, unknown> = {}): State {
  return {
    status: 'playing',
    seats: [seat(0), seat(1)],
    cells: [
      cell(0),
      cell(1, { owner: 0 }),
      cell(2, { owner: 0, level: 1, builtAtGlobalTurn: 9 }),
      cell(3, { owner: 0 }),
      cell(4, { owner: 0, mortgage: { principal: 75, feePaid: false } }),
      cell(5, { owner: 0 }),
    ],
    interrupts: [],
    cardChoice: null,
    globalEvent: null,
    globalTurn: 10,
    ...over,
  } as unknown as State;
}

describe('recommendDebtStep (#95 decision 3, D61)', () => {
  const m = { principal: 50, feePaid: false };

  it('first a holding without levels outside a full group, cheapest first', () => {
    // Infra (100) is outside any group; A and B are full.
    expect(recommendDebtStep(state(), config, 0)).toEqual({ kind: 'mortgage', cell: 3 });
    // B no longer full: cell 5 (75) is cheaper than the infra (100).
    const s = state();
    s.cells[4] = cell(4, { owner: 1 });
    expect(recommendDebtStep(s, config, 0)).toEqual({ kind: 'mortgage', cell: 5 });
  });

  it('then one in a full group without levels, cheapest first', () => {
    const s = state();
    s.cells[3] = cell(3);
    expect(recommendDebtStep(s, config, 0)).toEqual({ kind: 'mortgage', cell: 1 });
  });

  it('then a level, highest first', () => {
    const s = state();
    s.cells[1] = cell(1, { owner: 0, level: 1, builtAtGlobalTurn: 9 });
    s.cells[2] = cell(2, { owner: 0, level: 2, builtAtGlobalTurn: 9 });
    s.cells[3] = cell(3, { owner: 0, mortgage: m });
    s.cells[5] = cell(5, { owner: 0, mortgage: m });
    expect(recommendDebtStep(s, config, 0)).toEqual({ kind: 'sell', cell: 2 });
  });

  it('null when nothing is left to raise', () => {
    const s = state();
    s.cells[1] = cell(1, { owner: 0, mortgage: m });
    s.cells[2] = cell(2, { owner: 0, mortgage: m });
    s.cells[3] = cell(3, { owner: 0, mortgage: m });
    s.cells[5] = cell(5, { owner: 0, mortgage: m });
    expect(recommendDebtStep(s, config, 0)).toBeNull();
  });
});
