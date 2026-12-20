import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import { cellNumbers } from './chips.ts';
import type { Config, State } from './model.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const props = config.board.flatMap((d, i) => (d.kind === 'property' ? [i] : []));
const infra = config.board.findIndex((d) => d.kind === 'infra');

function state(owners: Record<number, number>, mortgaged: readonly number[] = []): State {
  return {
    cells: config.board.map((_, i) => ({
      index: i,
      owner: owners[i] ?? null,
      level: 0,
      mortgage: mortgaged.includes(i) ? { principal: 50, feePaid: false } : null,
    })),
    seats: [0, 1].map((seat) => ({ seat, role: null, status: 'active', position: 0 })),
    globalEvent: null,
  } as unknown as State;
}

describe('numbers on the island (plan I-L2)', () => {
  const [a = 0, b = 0, c = 0] = props;

  it('shows a free cell its price and no number where nothing can be owned', () => {
    const n = cellNumbers(state({}), config, 0);
    const def = config.board[a];
    if (def?.kind !== 'property') throw new Error('not a property');
    expect(n[a]).toEqual({ amount: config.groups[def.group].price, rent: false });
    expect(n[infra]).toEqual({ amount: config.infra.price, rent: false });
    expect(n[0]).toBeNull();
    expect(n).toHaveLength(config.board.length);
  });

  it("shows someone else's rent, never one's own cell or a mortgaged one", () => {
    const n = cellNumbers(state({ [a]: 1, [b]: 0, [c]: 1 }, [c]), config, 0);
    expect(n[a]?.rent).toBe(true);
    expect(n[a]?.amount).toBeGreaterThan(0);
    expect(n[b]).toBeNull();
    expect(n[c]).toBeNull();
  });

  it('shows a spectator every rent', () => {
    const n = cellNumbers(state({ [a]: 1, [b]: 0 }), config, null);
    expect(n[a]?.rent).toBe(true);
    expect(n[b]?.rent).toBe(true);
  });
});
