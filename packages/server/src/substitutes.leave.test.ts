/** Scenario audit r2 group 2 H-2 (spec §25 З150): «Вийти» (D243) gives the seat to the substitute at once. */
import { describe, expect, it } from 'vitest';
import type { MatchState, SeatId } from '@rollisle/engine';
import { SeatPresence, SUBSTITUTE_AFTER_MS } from './substitutes.ts';

const T0 = 1_000_000;

function st(statuses: readonly ('active' | 'bankrupt' | 'surrendered')[]): MatchState {
  return {
    status: 'playing',
    turn: { turnId: 1, seat: 0 as SeatId, phase: 'preRoll' },
    seats: statuses.map((status, i) => ({ seat: i, status })),
  } as unknown as MatchState;
}

describe('SeatPresence.leave', () => {
  it('the substitute plays at once, unrestricted, and the seat timers run', () => {
    const p = new SeatPresence([0, 1], T0);
    p.setConnected(1, false, T0);
    p.leave(1, T0);
    expect(p.control(1)).toBe('substitute');
    expect(p.restricted(1)).toBe(false);
    expect(p.frozen(1)).toBe(false);
    // Coming back returns the seat, as after a drop.
    p.setConnected(1, true, T0 + 1_000);
    expect(p.control(1)).toBe('human');
  });

  it('a solo match and a seat out of the game are left alone', () => {
    const solo = new SeatPresence([0], T0);
    solo.setConnected(0, false, T0);
    solo.leave(0, T0);
    expect(solo.control(0)).toBe('human');
    const p = new SeatPresence([0, 1, 2], T0);
    p.observe(st(['active', 'surrendered', 'active']), T0);
    p.setConnected(1, false, T0);
    p.leave(1, T0);
    expect(p.control(1)).toBe('human');
  });

  it('a surrendered seat with a closed tab gets no substitute after 30 s', () => {
    const p = new SeatPresence([0, 1, 2], T0);
    p.observe(st(['active', 'surrendered', 'active']), T0);
    p.setConnected(1, false, T0);
    p.tick(T0 + SUBSTITUTE_AFTER_MS + 1);
    expect(p.control(1)).toBe('human');
  });
});
