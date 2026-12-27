/** Scenario audit r6 group 3 C-1 (spec §25 З401): who is the last person at the table of a room with people. */
import type { MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { DISCONNECT_BUDGET_MS, SeatPresence } from './substitutes.ts';

const T0 = 1_000_000;

function st(statuses: readonly ('active' | 'bankrupt' | 'surrendered')[]): MatchState {
  return {
    status: 'playing',
    turn: { turnId: 1, seat: 2, phase: 'preRoll' },
    seats: statuses.map((status, i) => ({ seat: i, status })),
  } as unknown as MatchState;
}

describe('SeatPresence.loneHuman (З401)', () => {
  it('none in a solo room, nor while two people are at the table', () => {
    expect(new SeatPresence([0], T0).loneHuman()).toBeNull();
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(['active', 'active', 'active']), T0);
    expect(p.loneHuman()).toBeNull();
  });

  it('the one left when the friend is away for good (budget spent), also once it drops itself', () => {
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(['active', 'active', 'active']), T0);
    p.setConnected(1, false, T0);
    p.tick(T0 + DISCONNECT_BUDGET_MS - 1);
    expect(p.loneHuman()).toBeNull();
    p.tick(T0 + DISCONNECT_BUDGET_MS);
    expect(p.loneHuman()).toBe(0);
    p.setConnected(0, false, T0 + DISCONNECT_BUDGET_MS);
    expect(p.loneHuman()).toBe(0);
    // The friend back at the table: two people again.
    p.setConnected(1, true, T0 + DISCONNECT_BUDGET_MS + 1);
    expect(p.loneHuman()).toBeNull();
  });

  it('two who dropped together keep their budgets: nobody is the last person (D157 stands)', () => {
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(['active', 'active', 'active']), T0);
    p.setConnected(0, false, T0);
    p.setConnected(1, false, T0);
    p.tick(T0 + 10 * DISCONNECT_BUDGET_MS);
    expect(p.loneHuman()).toBeNull();
  });

  it('«Вийти» makes the friend away for good at once; the one who left is never the last person', () => {
    const p = new SeatPresence([0, 1, 2], T0);
    p.observe(st(['active', 'active', 'active']), T0);
    p.setConnected(1, false, T0);
    p.leave(1, T0);
    expect(p.loneHuman()).toBeNull();
    p.setConnected(2, false, T0);
    p.leave(2, T0);
    expect(p.loneHuman()).toBe(0);
    p.setConnected(0, false, T0);
    p.leave(0 as SeatId, T0);
    expect(p.loneHuman()).toBeNull();
  });

  it('a surrendered or bankrupt seat is not at the table', () => {
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(['surrendered', 'active', 'active']), T0);
    p.setConnected(1, false, T0);
    expect(p.loneHuman()).toBe(1);
    p.observe(st(['surrendered', 'bankrupt', 'active']), T0);
    expect(p.loneHuman()).toBeNull();
  });
});
