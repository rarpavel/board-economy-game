/**
 * Scenario audit r1 group 2 C1: the rematch window is long enough for a person still reading the results. In the
 * audit the third friend pressed «Реванш» about 20–25 s after the first one and was left out, a bot took the seat.
 */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { REMATCH_WINDOW_MS, RematchVote } from './rematch.ts';

const all = (...s: number[]): Set<SeatId> => new Set(s as SeatId[]);
const S = (n: number): SeatId => n as SeatId;

describe('rematch window (spec §25 З11)', () => {
  it('is 45 s from the first vote', () => {
    expect(REMATCH_WINDOW_MS).toBe(45_000);
  });

  it('a third person who presses 30 s after the first one still goes with the others', () => {
    const v = new RematchVote([S(0), S(1), S(2)], 0);
    expect(v.vote(S(0), 2_000)).toBe(true);
    expect(v.vote(S(1), 12_000)).toBe(true);
    expect(v.decide(22_000, all(0, 1, 2))).toEqual({ kind: 'wait' });
    expect(v.vote(S(2), 32_000)).toBe(true);
    expect(v.decide(32_000, all(0, 1, 2))).toEqual({ kind: 'start', ready: [0, 1, 2] });
  });

  it('whoever decided waits no longer than the window: the late one is left out at its end', () => {
    const v = new RematchVote([S(0), S(1), S(2)], 0);
    v.vote(S(0), 2_000);
    v.vote(S(1), 3_000);
    expect(v.decide(2_000 + REMATCH_WINDOW_MS - 1, all(0, 1, 2))).toEqual({ kind: 'wait' });
    expect(v.decide(2_000 + REMATCH_WINDOW_MS, all(0, 1, 2))).toEqual({
      kind: 'start',
      ready: [0, 1],
    });
  });
});
