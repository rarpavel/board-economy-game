import { describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import type { Config, State } from '../board/model.ts';
import { buildWhy, cellRent, whySnapshot } from './why.ts';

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
    A: { price: 100, baseRent: 10, levelPrice: 100 },
    B: { price: 150, baseRent: 15, levelPrice: 150 },
  },
  groupRentMultiplier: 2,
  levelRentMultipliers: [5, 15, 40],
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  deck: [],
  upgradeSaleBp: 5000,
  mortgageBp: 5000,
  roles: { logist: { id: 'logist', infraRentBonusBp: 5000 }, financier: { id: 'financier' } },
} as unknown as Config;

type Cell = State['cells'][number];
const cell = (index: number, over: Partial<Cell> = {}): Cell =>
  ({ index, owner: null, level: 0, mortgage: null, ...over }) as Cell;

function state(cells: Cell[], cash = 40, role: string | null = null): State {
  return {
    status: 'playing',
    seats: [
      { seat: 0, cash, role: null, status: 'active' },
      { seat: 1, cash: 500, role, status: 'active' },
    ],
    cells,
    interrupts: [],
    globalEvent: null,
  } as unknown as State;
}

const ev = (type: string, payload: Record<string, number | string | null>): WireEvent => ({
  type,
  payload,
});

describe('cell rent (mirror of the engine)', () => {
  it('base, full group, levels, infra with the logist', () => {
    const s = state(
      [
        cell(0),
        cell(1, { owner: 1 }),
        cell(2, { owner: 1, level: 2 }),
        cell(3, { owner: 1 }),
        cell(4, { owner: 1 }),
        cell(5, { owner: 0 }),
      ],
      40,
      'logist',
    );
    expect(cellRent(s, config, 1)).toBe(20);
    expect(cellRent(s, config, 2)).toBe(150);
    expect(cellRent(s, config, 3)).toBe(38);
    expect(cellRent(s, config, 4)).toBe(15);
    expect(cellRent(s, config, 0)).toBe(0);
  });
});

describe('«Чому так сталося» (#95 decision 7, texts-v1 §4.7)', () => {
  const events = [
    ev('MOVED', { seat: 0, from: 0, to: 1, steps: 1 }),
    ev('MONEY', { from: 0, to: 1, amount: 20, cause: 'rent' }),
    ev('MOVED', { seat: 1, from: 0, to: 5, steps: 5 }),
    ev('MOVED', { seat: 0, from: 1, to: 2, steps: 1 }),
    ev('MONEY', { from: 0, to: 1, amount: 150, cause: 'rent' }),
    ev('MONEY', { from: 0, to: null, amount: 300, cause: 'tax' }),
  ];

  it('biggest rent with its cell and owner; no full group → the group tip', () => {
    const s = state([
      cell(0),
      cell(1, { owner: 1 }),
      cell(2, { owner: 1, level: 2 }),
      cell(3),
      cell(4, { owner: 0 }),
      cell(5),
    ]);
    const why = buildWhy(events, 0, whySnapshot(s, config, 0));
    expect(why.payment).toEqual({ amount: 150, cell: 2, owner: 1 });
    expect(why.cash).toBe(40);
    expect(why.assets).toBe(75);
    expect(why.tip).toBe('group');
  });

  it('a full group but less cash than the biggest rent → the cash tip', () => {
    const s = state([
      cell(0),
      cell(1, { owner: 1 }),
      cell(2, { owner: 1, level: 2 }),
      cell(3),
      cell(4, { owner: 0 }),
      cell(5, { owner: 0 }),
    ]);
    expect(buildWhy(events, 0, whySnapshot(s, config, 0)).tip).toBe('cash');
  });

  it('a full group and cash for the biggest rent → the trade tip; no rent paid → no payment line', () => {
    const s = state(
      [
        cell(0),
        cell(1, { owner: 1 }),
        cell(2),
        cell(3),
        cell(4, { owner: 0 }),
        cell(5, { owner: 0 }),
      ],
      400,
    );
    const why = buildWhy(
      [ev('MONEY', { from: 0, to: null, amount: 300, cause: 'tax' })],
      0,
      whySnapshot(s, config, 0),
    );
    expect(why.tip).toBe('trade');
    expect(why.payment).toBeNull();
  });
});
