import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { actionHighlights } from './manage.ts';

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

describe('action highlights on the board (island plan I-A1)', () => {
  it('shows nothing until the basket opens, then the cells that take a level and the basket as «+1»', () => {
    expect(actionHighlights(state(), config, 0, { build: false, basket: [] })).toBeNull();
    // Cell 2 waits for its cooldown, group B is mortgaged: only cell 1 can take a level now.
    expect(actionHighlights(state(), config, 0, { build: true, basket: [1] })).toEqual({
      mode: 'build',
      cells: [1],
      plus: [1],
    });
  });

  it('in own debt, the holdings that can still raise cash, basket or not', () => {
    const debt = { kind: 'debt', debtor: 0, amount: 300 };
    expect(
      actionHighlights(state({ interrupts: [debt] }), config, 0, { build: true, basket: [] }),
    ).toEqual({
      mode: 'debt',
      cells: [1, 2, 3, 5],
    });
    expect(
      actionHighlights(state({ interrupts: [debt] }), config, 1, { build: true, basket: [] }),
    ).toBeNull();
  });
});
