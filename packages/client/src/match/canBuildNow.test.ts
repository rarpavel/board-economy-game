import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { canBuildNow } from './manage.ts';

// Re-audit r3 UI 3 M2: «Ярмарок» opens «Моє майно» only when a level can be built now.
const config = {
  board: [
    { kind: 'start' },
    { kind: 'property', group: 'A', indexInGroup: 0 },
    { kind: 'property', group: 'A', indexInGroup: 1 },
  ],
  groups: { A: { price: 100, baseRent: 2, levelPrice: 100 } },
} as unknown as Config;

type Cell = State['cells'][number];
const cell = (index: number, over: Partial<Cell> = {}): Cell =>
  ({ index, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null, ...over }) as Cell;
const state = (cells: Cell[]): State =>
  ({
    status: 'playing',
    seats: [
      { seat: 0, status: 'active' },
      { seat: 1, status: 'active' },
    ],
    cells,
    globalTurn: 10,
  }) as unknown as State;

describe('canBuildNow', () => {
  it('is false without a full group', () => {
    expect(
      canBuildNow(state([cell(0), cell(1, { owner: 0 }), cell(2, { owner: 1 })]), config, 0),
    ).toBe(false);
  });
  it('is true with a full group that can take a level', () => {
    expect(
      canBuildNow(state([cell(0), cell(1, { owner: 0 }), cell(2, { owner: 0 })]), config, 0),
    ).toBe(true);
  });
  it('is false when every cell of the group is blocked (max level or mortgage)', () => {
    const s = state([
      cell(0),
      cell(1, { owner: 0, level: 3 }),
      cell(2, { owner: 0, mortgage: { principal: 50, feePaid: false } as Cell['mortgage'] }),
    ]);
    expect(canBuildNow(s, config, 0)).toBe(false);
  });
});
