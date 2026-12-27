/** D158, scenario audit r2 group 2 M-3: the results put a seat left with «Вийти» last, as the statistics do. */
import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { resultRows } from './results.ts';

const config = {
  board: [{ kind: 'start' }],
  groups: {},
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  upgradeSaleBp: 5000,
  groupRentMultiplier: 2,
} as unknown as Config;
const seat = (n: number, cash: number) => ({
  seat: n,
  cash,
  jailPasses: 0,
  role: null,
  status: 'active',
});
const state = {
  status: 'finished',
  seats: [seat(0, 250), seat(1, 200), seat(2, 400)],
  cells: [],
  result: { ranking: [2, 0, 1] },
} as unknown as State;

describe('resultRows with leavers', () => {
  it('keeps the engine order without leavers', () => {
    expect(resultRows(state, config).map((r) => r.seat)).toEqual([2, 0, 1]);
  });
  it('moves a leaver to the end and marks it out', () => {
    const rows = resultRows(state, config, new Set([2]));
    expect(rows.map((r) => [r.seat, r.place])).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
    expect(rows[2]?.out).toBe(true);
    expect(rows[0]?.gap).toBe(0);
  });
});
