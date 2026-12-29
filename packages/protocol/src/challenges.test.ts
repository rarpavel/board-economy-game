/** Spec §25 З950: the tables are ones the rules allow, and a goal is won, lost or open when it should be. */
import { describe, expect, it } from 'vitest';
import { createRulesetConfig, type SeatId } from '@rollisle/engine';
import {
  bestGroup,
  CHALLENGES,
  challengeById,
  challengeStatus,
  levelsOf,
  mortgagedOf,
} from './challenges.ts';
import { ChallengeId, CreateChallengeOptions, CreateMatchOptions } from './index.ts';

const config = createRulesetConfig(90, 3);
type Seen = Parameters<typeof challengeStatus>[1];
type Cell = Seen['cells'][number];

function table(id: ChallengeId, over: Partial<Seen> = {}): Seen {
  const c = challengeById(id);
  const cells = config.board.map(
    (_, index) =>
      ({
        index,
        owner: null,
        level: 0,
        mortgage: null,
        builtAtGlobalTurn: null,
      }) as unknown as Cell,
  );
  [c.you, ...c.rivals].forEach((s, seat) =>
    s.holdings.forEach((x) => {
      cells[x.cell] = {
        ...(cells[x.cell] as Cell),
        owner: seat as SeatId,
        level: x.level ?? 0,
        mortgage: x.mortgaged === true ? { principal: 1, feePaid: false } : null,
      };
    }),
  );
  return {
    status: 'playing',
    round: 1,
    interrupts: [],
    cells,
    seats: [c.you, ...c.rivals].map((s, seat) => ({ seat, status: 'active', cash: s.cash })),
    ...over,
  } as unknown as Seen;
}
const status = (id: ChallengeId, s: Seen, capital: readonly number[] = [1, 2, 3]) =>
  challengeStatus(challengeById(id), s, config.board, (seat) => capital[seat] ?? 0);
const own = (s: Seen, cells: readonly number[], patch: Partial<Cell> = {}): Seen => ({
  ...s,
  cells: s.cells.map((x) => (cells.includes(x.index) ? { ...x, owner: 0 as SeatId, ...patch } : x)),
});

describe('tables', () => {
  it('there is one for each id, easy first', () => {
    expect(CHALLENGES.map((c) => c.id)).toEqual(ChallengeId.options);
    const rank = CHALLENGES.map((c) => ['easy', 'medium', 'hard'].indexOf(c.difficulty));
    expect(rank).toEqual([...rank].sort());
  });

  it.each(CHALLENGES.map((c) => [c.id, c] as const))('%s is a table the rules allow', (id, c) => {
    const seats = [c.you, ...c.rivals];
    const cells = seats.flatMap((s) => s.holdings.map((x) => x.cell));
    expect(new Set(cells).size).toBe(cells.length);
    for (const s of seats)
      for (const x of s.holdings) {
        const def = config.board[x.cell];
        expect(['property', 'infra']).toContain(def?.kind);
        if (x.level === undefined || def?.kind !== 'property') continue;
        // Levels stand only on a full group.
        const group = config.board.flatMap((d, i) =>
          d.kind === 'property' && d.group === def.group ? [i] : [],
        );
        expect(group.every((i) => s.holdings.some((y) => y.cell === i))).toBe(true);
      }
    expect(status(id, table(id))).toBe('open');
  });
});

describe('goals', () => {
  it('group: a whole group within the rounds, not while something is being settled', () => {
    const s = own(table('group'), [17, 19, 20]);
    expect(bestGroup(s, config.board)).toEqual({ have: 3, of: 3 });
    expect(status('group', s)).toBe('won');
    expect(status('group', { ...s, interrupts: [{}] })).toBe('open');
    expect(status('group', { ...s, round: 8 })).toBe('won');
    expect(status('group', { ...s, round: 9 })).toBe('lost');
  });

  it('build: levels count together', () => {
    const s = own(table('build'), [9, 10], { level: 3 });
    expect(levelsOf(s)).toBe(6);
    expect(status('build', s)).toBe('open');
    expect(status('build', own(s, [11], { level: 1 }))).toBe('won');
  });

  it('debt: no mortgage left and the cash kept', () => {
    const s = own(table('debt'), [1, 9, 13, 14], { mortgage: null });
    expect(mortgagedOf(table('debt'))).toBe(4);
    expect(status('debt', s)).toBe('open');
    const rich = { ...s, seats: s.seats.map((p) => ({ ...p, cash: 200 })) };
    expect(status('debt', rich)).toBe('won');
  });

  it('behind: the largest capital, alone, once the last round is over', () => {
    const s = table('behind');
    expect(status('behind', { ...s, round: 12 }, [9, 1, 1])).toBe('open');
    expect(status('behind', { ...s, round: 13 }, [9, 1, 1])).toBe('won');
    expect(status('behind', { ...s, round: 13 }, [9, 9, 1])).toBe('lost');
    expect(status('behind', { ...s, status: 'finished' }, [9, 1, 1])).toBe('won');
  });

  it('nobody left to play against wins; being out loses', () => {
    const s = table('duel');
    const out = (seat: number): Seen => ({
      ...s,
      seats: s.seats.map((p) => (p.seat === seat ? { ...p, status: 'bankrupt' } : p)),
    });
    expect(status('duel', out(1))).toBe('won');
    expect(status('duel', out(0))).toBe('lost');
    expect(status('duel', { ...s, round: 16 })).toBe('lost');
  });
});

it('a challenge is created by a message of its own; the usual one stays as version 8 has it', () => {
  const ask = { protocolVersion: 8, challenge: 'group' };
  expect(CreateChallengeOptions.safeParse(ask).success).toBe(true);
  expect(CreateChallengeOptions.safeParse({ ...ask, challenge: 'nope' }).success).toBe(false);
  expect(CreateChallengeOptions.safeParse({ ...ask, seats: 4 }).success).toBe(false);
  expect(CreateMatchOptions.safeParse({ ...ask, seats: 4 }).success).toBe(false);
});
