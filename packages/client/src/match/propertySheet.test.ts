import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { sheetRows, sheetSummary } from './propertySheet.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const cellsOf = (pred: (d: Config['board'][number]) => boolean): number[] =>
  config.board.flatMap((d, i) => (pred(d) ? [i] : []));
const groupA = cellsOf((d) => d.kind === 'property' && d.group === 'A');
const groupB = cellsOf((d) => d.kind === 'property' && d.group === 'B');
const infra = cellsOf((d) => d.kind === 'infra');

type Cell = State['cells'][number];
function state(owned: Record<number, Partial<Cell> & { owner: number }>): State {
  return {
    status: 'playing',
    seats: [0, 1].map((seat) => ({ seat, cash: 1000, role: null, status: 'active' })),
    cells: config.board.map(
      (_, index) =>
        ({
          index,
          owner: null,
          level: 0,
          mortgage: null,
          builtAtGlobalTurn: null,
          ...owned[index],
        }) as Cell,
    ),
    interrupts: [],
    globalEvent: null,
  } as unknown as State;
}

describe('«Моє майно» rows (UI redesign S5)', () => {
  const [a0 = -1, a1 = -1] = groupA;
  const [b0 = -1] = groupB;
  const [i0 = -1] = infra;
  const s = state({
    [i0]: { owner: 0 },
    [b0]: { owner: 0, mortgage: { principal: 50, feePaid: false } as Cell['mortgage'] },
    [a1]: { owner: 0 },
    [a0]: { owner: 1 },
  });

  it('lists a seat’s holdings group by group, infrastructure last, with group counts', () => {
    const rows = sheetRows(s, config, 0);
    expect(rows.map((r) => r.cell)).toEqual([a1, b0, i0]);
    expect(rows.map((r) => [r.group, r.have, r.total])).toEqual([
      ['A', 1, groupA.length],
      ['B', 1, groupB.length],
      [null, 1, infra.length],
    ]);
  });

  it('gives a mortgaged holding no rent and every holding its price', () => {
    const rows = sheetRows(s, config, 0);
    const b = rows.find((r) => r.cell === b0);
    expect(b?.mortgaged).toBe(true);
    expect(b?.rent).toBe(0);
    expect(rows.find((r) => r.cell === a1)?.rent).toBe(config.groups.A.baseRent);
    expect(sheetSummary(rows)).toEqual({
      count: 3,
      value: config.groups.A.price + config.groups.B.price + config.infra.price,
    });
  });

  it('shows another seat’s holdings the same way, and nothing for a seat without any', () => {
    expect(sheetRows(s, config, 1).map((r) => r.cell)).toEqual([a0]);
    expect(sheetSummary(sheetRows(state({}), config, 0))).toEqual({ count: 0, value: 0 });
  });
});
