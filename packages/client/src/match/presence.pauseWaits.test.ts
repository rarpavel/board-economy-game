import { describe, expect, it } from 'vitest';
import { pauseWaitsFor } from './presence.ts';

type Control = 'human' | 'substitute' | 'bot';
type Seat = 0 | 1 | 2 | 3;
const presence = (seats: [Seat, Control, boolean][]) => ({
  type: 'presence' as const,
  seq: 1,
  seats: seats.map(([seat, control, connected]) => ({ seat, control, connected })),
});
const left = (seats: Seat[]) => ({ type: 'leftSeats' as const, seq: 1, seats });

// Scenario audit r7 group 3 (spec §25 З405): Ілля (0) surrendered and watches, Соня (1) dropped, a bot at 2.
const seats = [
  { seat: 0, status: 'surrendered' as const },
  { seat: 1, status: 'active' as const },
  { seat: 2, status: 'active' as const },
];

describe('pauseWaitsFor', () => {
  it('one who surrendered waits for the one at the table who dropped', () => {
    const p = presence([
      [0, 'human', true],
      [1, 'substitute', false],
      [2, 'bot', true],
    ]);
    expect(pauseWaitsFor(seats, p, null, 0)).toEqual([1]);
  });

  it('one at the table gets null: their own «Продовжити?»', () => {
    const p = presence([
      [0, 'human', true],
      [1, 'human', true],
      [2, 'bot', true],
    ]);
    expect(pauseWaitsFor(seats, p, null, 1)).toBeNull();
  });

  it('a spectator waits too', () => {
    const p = presence([
      [0, 'human', true],
      [1, 'human', false],
      [2, 'bot', true],
    ]);
    expect(pauseWaitsFor(seats, p, null, null)).toEqual([1]);
  });

  it('«Вийти» is not waited for; all connected (tabs hidden) are all waited for', () => {
    const four = [...seats, { seat: 3, status: 'active' as const }];
    const p = presence([
      [0, 'human', true],
      [1, 'human', true],
      [2, 'bot', true],
      [3, 'human', true],
    ]);
    expect(pauseWaitsFor(four, p, left([3]), 0)).toEqual([1]);
    expect(pauseWaitsFor(four, p, null, 0)).toEqual([1, 3]);
  });

  it('one who left with «Вийти» and watches is not at the table', () => {
    const p = presence([
      [0, 'human', true],
      [1, 'substitute', false],
      [2, 'bot', true],
    ]);
    const all = seats.map((s) => ({ ...s, status: 'active' as const }));
    expect(pauseWaitsFor(all, p, left([0]), 0)).toEqual([1]);
  });
});
