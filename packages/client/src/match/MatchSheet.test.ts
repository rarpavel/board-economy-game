import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { placeOf } from './MatchSheet.tsx';

const config = {
  board: [{ kind: 'start' }],
  groups: {},
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  upgradeSaleBp: 5000,
} as unknown as Config;

const state = (cash: number[], out: number[] = []) =>
  ({
    seats: cash.map((c, seat) => ({
      seat,
      cash: c,
      jailPasses: 0,
      role: null,
      status: out.includes(seat) ? 'bankrupt' : 'active',
    })),
    cells: [{ index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null }],
  }) as unknown as State;

describe('sheet summary: place by capital (D5)', () => {
  it('place and gap to the leader among the active seats', () => {
    expect(placeOf(state([1500, 1800, 1200]), config, 0)).toEqual({ place: 2, gap: 300 });
    expect(placeOf(state([1500, 1800, 1200]), config, 1)).toEqual({ place: 1, gap: 0 });
    expect(placeOf(state([1500, 1800, 1200], [1]), config, 0)).toEqual({ place: 1, gap: 0 });
  });
});
