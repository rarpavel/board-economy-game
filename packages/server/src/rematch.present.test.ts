/** Network audit r5 H1 (spec §25 З345): a rematch starts only when a ready seat is present, however many are counted. */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { RematchVote } from './rematch.ts';

const s = (...xs: number[]): Set<SeatId> => new Set(xs as SeatId[]);

describe('RematchVote.decide with seats away (network audit r5 H1)', () => {
  it('everyone counted ready and one of them present: starts at once with all of them', () => {
    const v = new RematchVote([0, 1] as SeatId[], 0, 60_000, 45_000);
    v.vote(0 as SeatId, 1_000);
    v.vote(1 as SeatId, 2_000);
    expect(v.decide(2_000, s(0, 1), s(1))).toEqual({ kind: 'start', ready: [0, 1] });
  });

  it('the only ready seat is away: waits, and at the deadline nothing starts', () => {
    const v = new RematchVote([0, 1] as SeatId[], 0, 60_000, 45_000);
    v.vote(0 as SeatId, 1_000);
    expect(v.decide(2_000, s(0), s())).toEqual({ kind: 'wait' });
    expect(v.decide(46_000, s(0, 1), s(1))).toEqual({ kind: 'none' });
  });

  it('the away voter is back before the deadline: starts', () => {
    const v = new RematchVote([0, 1] as SeatId[], 0, 60_000, 45_000);
    v.vote(0 as SeatId, 1_000);
    expect(v.decide(2_000, s(0), s())).toEqual({ kind: 'wait' });
    expect(v.decide(30_000, s(0), s(0))).toEqual({ kind: 'start', ready: [0] });
  });

  it('without `present` it behaves as before (present = counted)', () => {
    const v = new RematchVote([0, 1] as SeatId[], 0, 60_000, 45_000);
    v.vote(0 as SeatId, 1_000);
    expect(v.decide(46_000, s(0))).toEqual({ kind: 'start', ready: [0] });
  });
});
