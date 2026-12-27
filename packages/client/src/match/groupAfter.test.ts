/** UI re-audit r6 personas M1 (spec §25 З241, D501): «{group}: після купівлі n з total» once a cell of it is held. */
import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { groupAfter } from './groupAfter.ts';

const config = createRulesetConfig(40, 3) as unknown as Config;
const inGroup = (g: string): number[] =>
  config.board.flatMap((d, i) => (d.kind === 'property' && d.group === g ? [i] : []));
const infra = config.board.findIndex((d) => d.kind === 'infra');
const state = (owners: Record<number, number>): State =>
  ({
    cells: config.board.map((_, index) => ({ index, owner: owners[index] ?? null })),
  }) as unknown as State;

describe('groupAfter', () => {
  const [a0 = -1, a1 = -1, a2 = -1] = inGroup('A');

  it('counts the lot with the cells the viewer holds', () => {
    expect(groupAfter(state({ [a0]: 1 }), config, a1, 1)).toEqual({
      group: 'A',
      n: 2,
      total: inGroup('A').length,
    });
    expect(groupAfter(state({ [a0]: 1, [a1]: 1 }), config, a2, 1)?.n).toBe(inGroup('A').length);
  });

  it("is null with nothing of the group, for another seat's cells, infrastructure or no seat", () => {
    expect(groupAfter(state({}), config, a1, 1)).toBeNull();
    expect(groupAfter(state({ [a0]: 2 }), config, a1, 1)).toBeNull();
    expect(groupAfter(state({ [a0]: 1 }), config, infra, 1)).toBeNull();
    expect(groupAfter(state({ [a0]: 1 }), config, a1, null)).toBeNull();
  });
});
