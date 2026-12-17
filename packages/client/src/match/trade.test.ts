import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import {
  EMPTY_BUNDLE,
  acceptWait,
  cellValue,
  checkDraft,
  groupChanges,
  pairLimit,
  priceCap,
  tradableCells,
  type Draft,
  type Offer,
} from './trade.ts';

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

const draft = (over: Partial<Draft> = {}): Draft => ({
  from: 0,
  to: 1,
  give: EMPTY_BUNDLE,
  get: EMPTY_BUNDLE,
  ...over,
});

describe('trade model', () => {
  it('values a mortgaged holding at nominal minus the redeem cost', () => {
    const s = state({
      cells: [cell(0), cell(1, { owner: 0, mortgage: { principal: 95, feePaid: false } })],
    });
    expect(cellValue(s, config, 1)).toBe(190 - 95 - 19);
    expect(cellValue(state(), config, 1)).toBe(190);
  });

  it('offers own holdings outside upgraded groups and past the reverse lock (К2, D238)', () => {
    expect(tradableCells(state(), config, 0, 1)).toEqual([1]);
    const locked = state({ tradeMoves: { 2: { from: 0, to: 1, round: 2 } } });
    expect(tradableCells(locked, config, 1, 0)).toEqual([3]);
    const free = state({ tradeMoves: { 2: { from: 0, to: 1, round: 1 } } });
    expect(tradableCells(free, config, 1, 0)).toEqual([2, 3]);
  });

  it('applies the 67% rule both ways; the cap for 190 is 283 (glossary 9)', () => {
    expect(priceCap(config, 190)).toBe(283);
    const fair = checkDraft(
      state(),
      config,
      draft({ give: { ...EMPTY_BUNDLE, cells: [1] }, get: { ...EMPTY_BUNDLE, cash: 128 } }),
    );
    expect(fair.problems).toEqual([]);
    expect(fair.percent).toBe(67);
    const cheap = checkDraft(
      state(),
      config,
      draft({ give: { ...EMPTY_BUNDLE, cells: [1] }, get: { ...EMPTY_BUNDLE, cash: 127 } }),
    );
    expect(cheap.problems).toEqual([{ kind: 'unfair' }]);
    const empty = checkDraft(state(), config, draft());
    expect(empty.problems).toEqual([{ kind: 'empty' }]);
  });

  it('flags cash over what a side holds, the pair limit and the last round', () => {
    const d = draft({ give: { ...EMPTY_BUNDLE, cells: [1] }, get: { ...EMPTY_BUNDLE, cash: 283 } });
    expect(checkDraft(state(), config, d).problems).toEqual([]);
    const poor = state({
      seats: [
        { seat: 0, cash: 500, role: null, status: 'active' },
        { seat: 1, cash: 200, role: null, status: 'active' },
      ],
    });
    expect(checkDraft(poor, config, d).problems).toEqual([{ kind: 'cash' }]);
    const used = state({ pairTrades: { '0-1': 2 }, lastRound: true });
    expect(checkDraft(used, config, d).problems).toEqual([
      { kind: 'lastRound' },
      { kind: 'pairLimit', used: 2, limit: 2 },
    ]);
    // D229: accepting an offer opened before the limit is still allowed.
    expect(checkDraft(used, config, d, true).problems).toEqual([
      { kind: 'pairLimit', used: 2, limit: 2 },
    ]);
  });

  it('gives the Negotiator 3 trades per pair (D58)', () => {
    const s = state({
      seats: [
        { seat: 0, cash: 500, role: 'negotiator', status: 'active' },
        { seat: 1, cash: 300, role: null, status: 'active' },
      ],
    });
    expect(pairLimit(s, config, 1, 0)).toEqual({ used: 0, limit: 3 });
  });

  it('names who completes or breaks a group (M06b)', () => {
    // Seat 0 gets cell 2 and completes group A.
    const complete = draft({
      get: { ...EMPTY_BUNDLE, cells: [2] },
      give: { ...EMPTY_BUNDLE, cash: 190 },
    });
    expect(groupChanges(state(), config, complete)).toEqual([0]);
    // Seat 0 gives cell 5 and breaks group B.
    const breaks = draft({
      give: { ...EMPTY_BUNDLE, cells: [5] },
      get: { ...EMPTY_BUNDLE, cash: 100 },
    });
    expect(groupChanges(state(), config, breaks)).toEqual([0]);
    const infra = draft({
      get: { ...EMPTY_BUNDLE, cells: [3] },
      give: { ...EMPTY_BUNDLE, cash: 200 },
    });
    expect(groupChanges(state(), config, infra)).toEqual([]);
  });

  it('waits for an auction, or for a debt of a seat outside the trade (§6.7)', () => {
    const offer = { from: 0, to: 1 } as Offer;
    expect(acceptWait(state(), offer)).toBeNull();
    expect(acceptWait(state({ interrupts: [{ kind: 'auction' }] }), offer)).toEqual({
      kind: 'auction',
    });
    expect(acceptWait(state({ interrupts: [{ kind: 'debt', debtor: 2 }] }), offer)).toEqual({
      kind: 'debt',
      debtor: 2,
    });
    expect(acceptWait(state({ interrupts: [{ kind: 'debt', debtor: 1 }] }), offer)).toBeNull();
  });
});
