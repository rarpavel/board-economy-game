import { describe, expect, it } from 'vitest';
import { flagShape, flagSvgPath } from './flags.ts';
import {
  boardModel,
  cellColorToken,
  jailCell,
  moves,
  tokenPositions,
  type Config,
  type State,
} from './model.ts';

const seat = (s: number, position: number, status = 'active') => ({ seat: s, position, status });

function fixture(): { state: State; config: Config } {
  const cells = Array.from({ length: 32 }, (_, i) => ({
    index: i,
    owner: null as number | null,
    level: 0 as 0 | 1 | 2 | 3,
    mortgage: null as { principal: number; feePaid: boolean } | null,
    builtAtGlobalTurn: null,
  }));
  const c1 = cells[1];
  const c3 = cells[3];
  if (c1 === undefined || c3 === undefined) throw new Error('cells');
  c1.owner = 0;
  c1.level = 2;
  c3.owner = 1;
  c3.mortgage = { principal: 30, feePaid: false };
  const board = Array.from({ length: 32 }, (_, i) =>
    i === 0
      ? { kind: 'start' as const }
      : i === 5
        ? { kind: 'infra' as const, infraIndex: 0 as const }
        : { kind: 'property' as const, group: 'A' as const, indexInGroup: 0 as const },
  );
  const state = {
    cells,
    seats: [seat(0, 1), seat(1, 1), seat(2, 7, 'bankrupt')],
  } as unknown as State;
  return { state, config: { board } as unknown as Config };
}

describe('board model (public state only)', () => {
  it('maps owners to player numbers, levels, mortgages and tokens', () => {
    const { state, config } = fixture();
    const cells = boardModel(state, config);
    expect(cells[1]).toMatchObject({ owner: 1, level: 2, mortgaged: false, tokens: [1, 2] });
    expect(cells[3]).toMatchObject({ owner: 2, mortgaged: true, tokens: [] });
    // A bankrupt player's token leaves the board.
    expect(cells[7]?.tokens).toEqual([]);
    expect(cells[0]).toMatchObject({ corner: true, colorToken: null });
    expect(cells[5]?.colorToken).toBe('infra');
    expect(cells[1]?.colorToken).toBe('group-a');
  });

  it('lists tokens that moved', () => {
    const { state } = fixture();
    const next = { ...state, seats: [seat(0, 9), seat(1, 1), seat(2, 7, 'bankrupt')] } as State;
    expect(moves(null, next)).toEqual([]);
    expect(moves(state, next)).toEqual([{ player: 1, from: 1, to: 9 }]);
  });

  it('token positions of active players; the jail cell', () => {
    const { state, config } = fixture();
    expect([...tokenPositions(state)]).toEqual([
      [1, 1],
      [2, 1],
    ]);
    expect(jailCell(config)).toBe(-1);
    const withJail = {
      board: [...config.board.slice(0, 8), { kind: 'jail' }, ...config.board.slice(9)],
    } as unknown as Config;
    expect(jailCell(withJail)).toBe(8);
  });

  it('cell colors come from group and infra tokens', () => {
    expect(cellColorToken({ kind: 'property', group: 'F', indexInGroup: 2 })).toBe('group-f');
    expect(cellColorToken({ kind: 'event' })).toBeNull();
  });
});

describe('owner flags (Z11, Z18)', () => {
  it('five different shapes', () => {
    const paths = [1, 2, 3, 4, 5].map(flagSvgPath);
    expect(new Set(paths).size).toBe(5);
    expect(() => flagShape(6)).toThrow();
    expect(flagSvgPath(1)).toBe('M1 0 L10 3 L1 6 Z');
  });
});
