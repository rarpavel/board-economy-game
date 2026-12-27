/** Retention audit r3 L1 (spec §25 З442): a whole group without levels gets «build», not «collect a group». */
import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { lossTip, ownsWholeGroup } from './results.ts';

const config = {
  board: [
    { kind: 'start' },
    { kind: 'property', group: 'A', indexInGroup: 0 },
    { kind: 'property', group: 'A', indexInGroup: 1 },
    { kind: 'property', group: 'B', indexInGroup: 0 },
    { kind: 'property', group: 'B', indexInGroup: 1 },
  ],
  groups: {
    A: { price: 100, baseRent: 10, levelPrice: 100 },
    B: { price: 150, baseRent: 15, levelPrice: 150 },
  },
} as unknown as Config;

const stateWith = (owners: (number | null)[]): State =>
  ({
    cells: owners.map((owner, index) => ({ index, owner, level: 0, mortgage: null })),
  }) as unknown as State;

const row = (levels: number) => ({
  place: 3,
  out: false,
  capital: { cash: 100, holdings: 300, levels, pass: 0, total: 400 + levels },
});

describe('lossTip with a whole group', () => {
  it('a whole group and no level: build', () => {
    expect(lossTip(row(0), true)).toBe('build');
  });
  it('no whole group: still collect a group; levels: still trade', () => {
    expect(lossTip(row(0), false)).toBe('group');
    expect(lossTip(row(0))).toBe('group');
    expect(lossTip(row(100), true)).toBe('trade');
  });
  it('ownsWholeGroup reads the cells of every group', () => {
    expect(ownsWholeGroup(stateWith([null, 0, 0, 1, null]), config, 0)).toBe(true);
    expect(ownsWholeGroup(stateWith([null, 0, 1, 0, null]), config, 0)).toBe(false);
    expect(ownsWholeGroup(stateWith([null, 0, 0, 1, null]), config, 1)).toBe(false);
  });
  it('a mortgaged cell in the group: no build there yet', () => {
    const s = stateWith([null, 0, 0, 1, null]);
    const cells = s.cells as unknown as { mortgage: unknown }[];
    if (cells[2] !== undefined) cells[2].mortgage = { since: 0 };
    expect(ownsWholeGroup(s, config, 0)).toBe(false);
  });
});
