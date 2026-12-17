import { describe, expect, it } from 'vitest';
import { effectiveBotLevel, LADDER_START, nextLadder, type LadderState } from './ladder.ts';

const st = (level: LadderState['level'], lossStreak = 0): LadderState => ({ level, lossStreak });

describe('#97 bot ladder (Р4-К4)', () => {
  it.each([
    // [before, place, players, after]
    [st('easy'), 1, 4, st('intermediate')],
    [st('intermediate', 1), 1, 4, st('medium')],
    [st('medium'), 1, 2, st('medium')],
    [st('medium', 1), 1, 4, st('medium')],
    [st('medium'), 2, 4, st('medium', 1)],
    [st('medium', 1), 4, 4, st('intermediate')],
    [st('intermediate', 1), 3, 4, st('easy')],
    [st('easy', 1), 2, 2, st('easy')],
    [st('easy'), 3, 5, st('easy', 1)],
  ] as const)('%o, place %i of %i → %o', (before, place, players, after) => {
    expect(nextLadder(before, place, players)).toEqual(after);
  });

  it('a win resets the streak; a step resets it too', () => {
    let s = nextLadder(LADDER_START, 2, 4);
    expect(s).toEqual(st('easy', 1));
    s = nextLadder(s, 1, 4);
    expect(s).toEqual(st('intermediate'));
    s = nextLadder(nextLadder(s, 2, 4), 2, 4);
    expect(s).toEqual(st('easy'));
    expect(nextLadder(s, 2, 4)).toEqual(st('easy', 1));
  });

  it('a place outside 1…players is not a result', () => {
    for (const [place, players] of [
      [0, 4],
      [5, 4],
      [1.5, 4],
    ] as const)
      expect(nextLadder(st('intermediate', 1), place, players)).toEqual(st('intermediate', 1));
  });

  it('the lock wins over the earned level', () => {
    expect(effectiveBotLevel('medium', null)).toBe('medium');
    expect(effectiveBotLevel('medium', 'easy')).toBe('easy');
  });
});
