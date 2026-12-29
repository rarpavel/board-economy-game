/** Spec §25 З702: who moves next, as the «Хід» tab says it in others' turn. */
import { describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { seatsNext } from './TurnWait.tsx';

const state = (
  now: number | null,
  out: readonly number[] = [],
  lastRound = false,
  skips: readonly number[] = [],
): State =>
  ({
    lastRound,
    turn: now === null ? null : { seat: now },
    seats: [0, 1, 2, 3].map((seat) => ({
      seat,
      skipTurns: skips.includes(seat) ? 1 : 0,
      status: out.includes(seat) ? 'bankrupt' : 'active',
    })),
  }) as unknown as State;

describe('seatsNext', () => {
  it('names the seats before the viewer, round the table', () => {
    expect(seatsNext(state(1), 0)).toEqual({ before: [2, 3], you: true });
    expect(seatsNext(state(3), 2)).toEqual({ before: [0, 1], you: true });
  });
  it('is empty when the viewer moves next', () => {
    expect(seatsNext(state(3), 0)).toEqual({ before: [], you: true });
  });
  it('skips the ones out of the game', () => {
    expect(seatsNext(state(1, [2]), 0)).toEqual({ before: [3], you: true });
  });
  it('does not name one who misses the turn, nor promise it to a viewer who does', () => {
    expect(seatsNext(state(1, [], false, [2]), 0)).toEqual({ before: [3], you: true });
    expect(seatsNext(state(1, [], false, [0]), 0)).toEqual({ before: [2, 3], you: false });
    expect(seatsNext(state(3, [1, 2], false, [0]), 0)).toBeNull();
  });
  it('goes round the whole table for one who does not play', () => {
    expect(seatsNext(state(1), null)).toEqual({ before: [2, 3, 0], you: false });
    expect(seatsNext(state(1, [0]), 0)).toEqual({ before: [2, 3], you: false });
  });
  it('promises nothing in the last round, without a turn or with nobody left', () => {
    expect(seatsNext(state(1, [], true), 0)).toBeNull();
    expect(seatsNext(state(null), 0)).toBeNull();
    expect(seatsNext(state(1, [0, 2, 3]), 0)).toBeNull();
  });
});
