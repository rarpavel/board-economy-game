/** #93 decision 4: the rematch vote as a pure model. */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS, RematchVote } from './rematch.ts';

const all = (...s: number[]): Set<SeatId> => new Set(s as SeatId[]);
const S = (n: number): SeatId => n as SeatId;

describe('RematchVote', () => {
  it('waits for the first vote while the results room is open; nobody ready → no rematch', () => {
    const v = new RematchVote([S(0), S(2), S(3)], 0);
    expect(v.decide(RESULTS_WINDOW_MS - 1, all(0, 2, 3))).toEqual({ kind: 'wait' });
    expect(v.closeAt).toBe(RESULTS_WINDOW_MS);
    expect(v.decide(RESULTS_WINDOW_MS, all(0, 2, 3))).toEqual({ kind: 'none' });
    expect(v.done).toBe(true);
  });

  it('the first vote opens a 20 s window; all connected humans ready → starts at once', () => {
    const v = new RematchVote([S(0), S(1)], 0);
    expect(v.vote(S(1), 5_000)).toBe(true);
    expect(v.deadlineAt).toBe(5_000 + REMATCH_WINDOW_MS);
    expect(v.decide(5_000, all(0, 1))).toEqual({ kind: 'wait' });
    expect(v.vote(S(0), 6_000)).toBe(true);
    expect(v.decide(6_000, all(0, 1))).toEqual({ kind: 'start', ready: [0, 1] });
  });

  it('deadline with 1 of 3 ready starts with that one', () => {
    const v = new RematchVote([S(0), S(1), S(2)], 0);
    v.vote(S(2), 1_000);
    expect(v.readyOf(all(0, 1, 2))).toEqual([2]);
    expect(v.of(all(0, 1, 2))).toBe(3);
    expect(v.decide(1_000 + REMATCH_WINDOW_MS - 1, all(0, 1, 2))).toEqual({ kind: 'wait' });
    expect(v.decide(1_000 + REMATCH_WINDOW_MS, all(0, 1, 2))).toEqual({
      kind: 'start',
      ready: [2],
    });
  });

  it('disconnected humans are not counted: the ready rest starts at once', () => {
    const v = new RematchVote([S(0), S(1), S(2)], 0);
    v.vote(S(0), 1_000);
    expect(v.decide(1_000, all(0, 1, 2))).toEqual({ kind: 'wait' });
    expect(v.of(all(0))).toBe(1);
    expect(v.decide(2_000, all(0))).toEqual({ kind: 'start', ready: [0] });
  });

  it('a ready human who disconnected is not taken into the rematch', () => {
    const v = new RematchVote([S(0), S(1)], 0);
    v.vote(S(0), 1_000);
    expect(v.decide(1_000 + REMATCH_WINDOW_MS, all(1))).toEqual({ kind: 'none' });
  });

  it('votes after the 60 s, after the window or after the decision are refused', () => {
    const late = new RematchVote([S(0)], 0);
    expect(late.vote(S(0), RESULTS_WINDOW_MS)).toBe(false);
    const v = new RematchVote([S(0), S(1), S(2)], 0);
    v.vote(S(0), 50_000);
    // A window opened in time runs to its end even past the 60 s.
    expect(v.closeAt).toBe(50_000 + REMATCH_WINDOW_MS);
    expect(v.vote(S(1), 65_000)).toBe(true);
    expect(v.vote(S(2), 50_000 + REMATCH_WINDOW_MS)).toBe(false);
    v.decide(50_000 + REMATCH_WINDOW_MS, all(0, 1, 2));
    expect(v.vote(S(2), 50_000)).toBe(false);
  });

  it('bot seats cannot vote; a repeated vote changes nothing', () => {
    const v = new RematchVote([S(0)], 0);
    expect(v.vote(S(3), 1_000)).toBe(false);
    expect(v.deadlineAt).toBeNull();
    v.vote(S(0), 1_000);
    v.vote(S(0), 2_000);
    expect(v.deadlineAt).toBe(1_000 + REMATCH_WINDOW_MS);
  });

  it('a decided vote stays decided', () => {
    const v = new RematchVote([S(0)], 0);
    v.vote(S(0), 1_000);
    expect(v.decide(1_000, all(0))).toEqual({ kind: 'start', ready: [0] });
    expect(v.decide(1_000, all(0))).toEqual({ kind: 'none' });
  });
});
