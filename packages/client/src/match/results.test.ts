import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { capitalOf, clockText, resultRows } from './results.ts';

const config = {
  board: [
    { kind: 'start' },
    { kind: 'property', group: 'A', indexInGroup: 0 },
    { kind: 'property', group: 'A', indexInGroup: 1 },
    { kind: 'infra', infraIndex: 0 },
  ],
  groups: { A: { price: 100, baseRent: 2, levelPrice: 100 } },
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  upgradeSaleBp: 5000,
} as unknown as Config;

const cell = (index: number, over: Record<string, unknown> = {}) => ({
  index,
  owner: null,
  level: 0,
  mortgage: null,
  builtAtGlobalTurn: null,
  ...over,
});

const state = {
  seats: [
    { seat: 0, cash: 300, jailPasses: 1, role: null, status: 'active' },
    { seat: 1, cash: 900, jailPasses: 0, role: null, status: 'active' },
    { seat: 2, cash: 0, jailPasses: 0, role: null, status: 'bankrupt' },
  ],
  cells: [
    cell(0),
    cell(1, { owner: 0, level: 2 }),
    cell(2, { owner: 0, level: 2 }),
    cell(3, { owner: 1, mortgage: { principal: 100, feePaid: false } }),
  ],
  result: { reason: 'time', ranking: [1, 0, 2] },
} as unknown as State;

describe('results', () => {
  it('capital = cash + holdings at value + levels at sale value + pass (glossary 18)', () => {
    expect(capitalOf(state, config, 0)).toEqual({
      cash: 300,
      holdings: 200,
      levels: 200,
      pass: 50,
      total: 750,
    });
    // Mortgaged infra: 200 − (100 + 20).
    expect(capitalOf(state, config, 1).holdings).toBe(80);
  });

  it('rows follow the server ranking with the gap to the leader', () => {
    expect(
      resultRows(state, config).map((r) => [r.place, r.seat, r.capital.total, r.gap, r.out]),
    ).toEqual([
      [1, 1, 980, 0, false],
      [2, 0, 750, 230, false],
      [3, 2, 0, 980, true],
    ]);
  });

  it('formats the clock as m:ss', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(754_900)).toBe('12:34');
  });
});
