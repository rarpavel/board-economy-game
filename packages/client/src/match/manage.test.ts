import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import {
  activeDebt,
  basketTotal,
  buildGroups,
  builderSaving,
  holdings,
  liquidationValue,
  manageMode,
  redeemCost,
  upgradePrice,
} from './manage.ts';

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

describe('management model', () => {
  it('prices a level with builder, «Ярмарок», «Толока» and the 50% floor (D100, D226)', () => {
    const s = state();
    expect(upgradePrice(s, config, 0, 'A', false, false)).toBe(100);
    expect(upgradePrice(s, config, 0, 'A', true, false)).toBe(75);
    const builder = state({ seats: [seat(0, { role: 'builder' }), seat(1)] });
    // ceil(150 × 0.85) = 128.
    expect(upgradePrice(builder, config, 0, 'B', false, false)).toBe(128);
    // ceil(150 × 0.85 × 0.75 × 0.75) = 72 is under the floor ceil(150 × 0.5) = 75.
    expect(upgradePrice(builder, config, 0, 'B', true, true)).toBe(75);
  });

  it('applies one discount a level in index order: «Ярмарок» first, then «Толока» (D256)', () => {
    const s = state({
      seats: [seat(0, { fairDiscountThisTurn: true, upgradeDiscountToken: 1 }), seat(1)],
    });
    expect(basketTotal(s, config, 0, [2, 1])).toBe(75 + 75);
    expect(basketTotal(state(), config, 0, [1, 2])).toBe(200);
    const builder = state({ seats: [seat(0, { role: 'builder' }), seat(1)] });
    expect(builderSaving(builder, config, 0, [1, 2])).toBe(30);
    expect(builderSaving(state(), config, 0, [1, 2])).toBe(0);
  });

  it('lists full groups with the reason a cell cannot take a level (D24, D56)', () => {
    // Two seats: cell 2 built at global turn 9 waits until turn 11.
    expect(buildGroups(state(), config, 0)).toEqual([
      {
        group: 'A',
        rows: [
          { cell: 1, level: 0, block: null },
          { cell: 2, level: 1, block: { kind: 'cooldown', turns: 1 } },
        ],
      },
      {
        group: 'B',
        rows: [
          { cell: 4, level: 0, block: { kind: 'mortgage' } },
          { cell: 5, level: 0, block: { kind: 'mortgage' } },
        ],
      },
    ]);
    expect(buildGroups(state(), config, 1)).toEqual([]);
  });

  it('mortgage, redeem and level sale values; liquidation value (§4.8)', () => {
    const s = state();
    expect(redeemCost(s, config, 4)).toBe(75 + 15);
    expect(holdings(s, config, 0)).toEqual([
      { cell: 1, level: 0, mortgaged: false, mortgage: 50, redeem: null, sell: null },
      { cell: 2, level: 1, mortgaged: false, mortgage: null, redeem: null, sell: 50 },
      { cell: 3, level: 0, mortgaged: false, mortgage: 100, redeem: null, sell: null },
      { cell: 4, level: 0, mortgaged: true, mortgage: null, redeem: 90, sell: null },
      { cell: 5, level: 0, mortgaged: false, mortgage: 75, redeem: null, sell: null },
    ]);
    // cash 1000 + sale 50 + mortgages 50 + 50 + 100 + 75 (cell 2 can be mortgaged once its level is sold).
    expect(liquidationValue(s, config, 0)).toBe(1325);
    const financier = state({ seats: [seat(0, { role: 'financier' }), seat(1)] });
    expect(redeemCost(financier, config, 4)).toBe(75);
  });

  it('allows management outside interrupts, only selling and mortgaging in own debt', () => {
    expect(manageMode(state(), 0)).toBe('all');
    const debt = { kind: 'debt', debtor: 0, amount: 300 };
    expect(manageMode(state({ interrupts: [debt] }), 0)).toBe('debt');
    expect(manageMode(state({ interrupts: [debt] }), 1)).toBe('none');
    expect(manageMode(state({ cardChoice: { seat: 0 } }), 0)).toBe('none');
    expect(activeDebt(state({ interrupts: [debt] }))).toBe(debt);
    expect(activeDebt(state({ interrupts: [debt, { kind: 'auction' }] }))).toBeNull();
  });
});
