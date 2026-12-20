/** UI redesign S9: the level view of «Профіль» from total XP. */
import { describe, expect, it } from 'vitest';
import { progressOf } from './levels.ts';

describe('progressOf', () => {
  it('XP into the level and the level cost; none at 30', () => {
    expect(progressOf(0)).toEqual({ level: 1, stars: 0, xpTotal: 0, xp: 0, next: 150 });
    expect(progressOf(580)).toEqual({ level: 4, stars: 0, xpTotal: 580, xp: 10, next: 270 });
    expect(progressOf(10_439)).toEqual({
      level: 20,
      stars: 0,
      xpTotal: 10_439,
      xp: 749,
      next: 750,
    });
    expect(progressOf(17_190 + 1_500)).toEqual({
      level: 30,
      stars: 2,
      xpTotal: 18_690,
      xp: 0,
      next: null,
    });
    expect(progressOf(-5)).toEqual({ level: 1, stars: 0, xpTotal: 0, xp: 0, next: 150 });
  });
});
