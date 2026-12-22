import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { EMPTY_BUNDLE, checkDraft, type Draft } from './trade.ts';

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
    A: { price: 190, baseRent: 2, levelPrice: 50 },
    B: { price: 100, baseRent: 2, levelPrice: 50 },
  },
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  trade: { minReceiveBp: 6700, maxTradesPerPair: 2, reverseTradeLockRounds: 3 },
  roles: { negotiator: { id: 'negotiator', maxTradesPerPair: 3 } },
} as unknown as Config;

type Cell = State['cells'][number];
const cell = (index: number, over: Partial<Cell> = {}): Cell =>
  ({ index, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null, ...over }) as Cell;

function state(over: Record<string, unknown> = {}): State {
  return {
    status: 'playing',
    seats: [
      { seat: 0, cash: 500, role: null, status: 'active', jailPasses: 0 },
      { seat: 1, cash: 300, role: null, status: 'active', jailPasses: 0 },
    ],
    cells: [
      cell(0),
      cell(1, { owner: 0 }),
      cell(2, { owner: 1 }),
      cell(3, { owner: 1 }),
      cell(4, { owner: 0, level: 1 }),
      cell(5, { owner: 0 }),
    ],
    interrupts: [],
    trades: {},
    pairTrades: {},
    tradeMoves: {},
    round: 4,
    lastRound: false,
    ...over,
  } as unknown as State;
}

describe('checkDraft: cash goes one way only (D268)', () => {
  const draft = (give: number, get: number): Draft => ({
    from: 0,
    to: 1,
    give: { ...EMPTY_BUNDLE, cash: give, cells: [1] },
    get: { ...EMPTY_BUNDLE, cash: get },
  });

  it('flags cash on both sides', () => {
    expect(checkDraft(state(), config, draft(10, 200)).problems).toContainEqual({
      kind: 'cashBothSides',
    });
  });

  it('does not flag cash on one side', () => {
    expect(checkDraft(state(), config, draft(0, 200)).problems).not.toContainEqual({
      kind: 'cashBothSides',
    });
  });
});
