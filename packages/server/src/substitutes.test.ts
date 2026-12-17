import { describe, expect, it } from 'vitest';
import type { MatchState, SeatId } from '@rollisle/engine';
import {
  ALL_GONE_MS,
  DISCONNECT_BUDGET_MS,
  RESTORE_GRACE_MS,
  SeatPresence,
  SUBSTITUTE_AFTER_MS,
} from './substitutes.ts';
import { metrics } from './metrics.ts';

const T0 = 1_000_000;

/** The parts of a state SeatPresence reads: status, turn and seat statuses. */
function st(
  turnId: number | null,
  seat: SeatId,
  statuses: readonly ('active' | 'bankrupt' | 'surrendered')[] = ['active', 'active', 'active'],
): MatchState {
  return {
    status: 'playing',
    turn: turnId === null ? null : { turnId, seat, phase: 'preRoll' },
    seats: statuses.map((status, i) => ({ seat: i, status })),
  } as unknown as MatchState;
}

describe('SeatPresence: drops and the disconnect budget (#67 rules 1a, 2; D161, D177)', () => {
  it('a seat without a socket for 30 s gets the restricted substitute, the full one after 90 s of budget', () => {
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(1, 2), T0);
    p.setConnected(1, false, T0);
    expect(p.frozen(1)).toBe(true);
    expect(p.tick(T0 + SUBSTITUTE_AFTER_MS - 1)).toEqual([]);
    expect(p.control(1)).toBe('human');
    expect(p.nextWake(T0)).toBe(T0 + SUBSTITUTE_AFTER_MS);
    expect(p.tick(T0 + SUBSTITUTE_AFTER_MS)).toEqual([1]);
    expect(p.control(1)).toBe('substitute');
    expect(p.restricted(1)).toBe(true);
    expect(p.nextWake(T0 + SUBSTITUTE_AFTER_MS)).toBe(T0 + DISCONNECT_BUDGET_MS);
    expect(p.tick(T0 + DISCONNECT_BUDGET_MS)).toEqual([1]);
    expect(p.restricted(1)).toBe(false);
    expect(p.frozen(1)).toBe(false);
    expect(p.control(1)).toBe('substitute');
  });

  it('budget spent across several drops adds up', () => {
    const p = new SeatPresence([0, 1], T0);
    p.setConnected(1, false, T0);
    p.setConnected(1, true, T0 + 50_000);
    p.setConnected(1, false, T0 + 100_000);
    expect(p.frozen(1)).toBe(true);
    // 50 s spent before; 40 s left
    expect(p.nextWake(T0 + 100_000)).toBe(T0 + 100_000 + SUBSTITUTE_AFTER_MS);
    p.tick(T0 + 100_000 + SUBSTITUTE_AFTER_MS);
    expect(p.restricted(1)).toBe(true);
    p.tick(T0 + 140_000);
    expect(p.frozen(1)).toBe(false);
    expect(p.snapshot().find((x) => x.seat === 1)?.budgetMs).toBe(DISCONNECT_BUDGET_MS);
  });

  it('a reconnect returns a seat taken for the drop', () => {
    const p = new SeatPresence([0, 1], T0);
    p.setConnected(1, false, T0);
    p.tick(T0 + SUBSTITUTE_AFTER_MS);
    expect(p.control(1)).toBe('substitute');
    p.setConnected(1, true, T0 + SUBSTITUTE_AFTER_MS + 1);
    expect(p.control(1)).toBe('human');
    expect(p.connected(1)).toBe(true);
  });

  it('no budget is spent while no other human is connected', () => {
    const p = new SeatPresence([0, 1], T0);
    p.setConnected(0, false, T0);
    p.setConnected(1, false, T0);
    p.setConnected(0, true, T0 + 60_000);
    expect(p.snapshot().map((x) => x.budgetMs)).toEqual([0, 0]);
  });

  it('a solo match never uses the budget and has no drop substitute (Пауза в соло is #68)', () => {
    const p = new SeatPresence([0], T0);
    p.setConnected(0, false, T0);
    expect(p.frozen(0)).toBe(false);
    expect(p.tick(T0 + 10 * 60_000)).toEqual([]);
    expect(p.control(0)).toBe('human');
    expect(p.noHumansDue(T0 + 10 * 60_000)).toBe(false);
    expect(p.nextWake(T0)).toBeNull();
    expect(p.snapshot()[0]?.budgetMs).toBe(0);
  });

  it('after a restore the first 30 s spend no budget; budgets and counters carry over', () => {
    const p = new SeatPresence([0, 1], T0, [
      { seat: 0, budgetMs: 0, idleTurns: 0, turnsTotal: 4, turnsSubstituted: 1, substituted: null },
      {
        seat: 1,
        budgetMs: 20_000,
        idleTurns: 1,
        turnsTotal: 3,
        turnsSubstituted: 0,
        substituted: null,
      },
    ]);
    expect(p.connected(0)).toBe(false);
    p.setConnected(0, true, T0 + 10_000);
    p.tick(T0 + RESTORE_GRACE_MS);
    expect(p.snapshot().find((x) => x.seat === 1)?.budgetMs).toBe(20_000);
    p.tick(T0 + RESTORE_GRACE_MS + 5_000);
    expect(p.snapshot().find((x) => x.seat === 1)?.budgetMs).toBe(25_000);
    expect(p.turns()).toEqual([
      { seat: 0, total: 4, substituted: 1 },
      { seat: 1, total: 3, substituted: 0 },
    ]);
  });
});

describe('SeatPresence: idle turns (#67 rule 1b, D263)', () => {
  it('two own turns in a row without an action → substitute; «Я тут» returns the seat', () => {
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(1, 0), T0);
    p.observe(st(2, 1), T0); // turn 1 of seat 0 ended without an action
    p.observe(st(3, 0), T0);
    expect(p.control(0)).toBe('human');
    p.observe(st(4, 1), T0); // second idle turn
    expect(p.control(0)).toBe('substitute');
    expect(p.restricted(0)).toBe(false);
    // a reconnect alone does not return an idle seat
    p.setConnected(0, false, T0);
    p.setConnected(0, true, T0 + 1);
    expect(p.control(0)).toBe('substitute');
    p.playerBack(0);
    expect(p.control(0)).toBe('human');
  });

  it('one action in a turn (even one the server ended) resets the count', () => {
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(1, 0), T0);
    p.observe(st(2, 1), T0); // idle 1
    const own = st(3, 0);
    p.observe(own, T0);
    p.playerActed(0, own);
    p.observe(st(4, 1), T0); // acted: reset
    p.observe(st(5, 0), T0);
    p.observe(st(6, 1), T0); // idle 1
    expect(p.control(0)).toBe('human');
  });

  it("an action in someone else's turn does not make the own turn active", () => {
    const p = new SeatPresence([0, 1], T0);
    const other = st(1, 1);
    p.observe(other, T0);
    p.playerActed(0, other); // a bid in seat 1's turn
    p.observe(st(2, 0), T0);
    p.observe(st(3, 1), T0);
    p.observe(st(4, 0), T0);
    p.observe(st(5, 1), T0);
    expect(p.control(0)).toBe('substitute');
  });

  it('counts turns played and turns the substitute played', () => {
    const p = new SeatPresence([0, 1], T0);
    p.setConnected(0, false, T0);
    p.tick(T0 + SUBSTITUTE_AFTER_MS);
    p.observe(st(1, 0), T0 + SUBSTITUTE_AFTER_MS);
    p.observe(st(2, 1), T0 + SUBSTITUTE_AFTER_MS);
    p.setConnected(0, true, T0 + 40_000);
    const own = st(3, 0);
    p.observe(own, T0 + 40_000);
    p.playerActed(0, own);
    p.observe(st(4, 1), T0 + 40_000);
    expect(p.turns()).toEqual([
      { seat: 0, total: 2, substituted: 1 },
      { seat: 1, total: 1, substituted: 0 },
    ]);
  });
});

describe('SeatPresence: no humans left (#67 rule 5, D157, D223)', () => {
  it('at once when no active human is left', () => {
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(1, 2, ['bankrupt', 'surrendered', 'active']), T0);
    expect(p.noHumansDue(T0)).toBe(true);
    expect(p.nextWake(T0)).toBe(T0);
  });

  it('after 2 min when every human of a multi-human room is disconnected', () => {
    const p = new SeatPresence([0, 1], T0);
    p.setConnected(0, false, T0);
    p.setConnected(1, false, T0 + 10_000);
    expect(p.noHumansDue(T0 + 10_000 + ALL_GONE_MS - 1)).toBe(false);
    p.tick(T0 + 10_000 + DISCONNECT_BUDGET_MS);
    expect(p.nextWake(T0 + 10_000 + DISCONNECT_BUDGET_MS)).toBe(T0 + 10_000 + ALL_GONE_MS);
    expect(p.noHumansDue(T0 + 10_000 + ALL_GONE_MS)).toBe(true);
    p.setConnected(1, true, T0 + 10_000 + ALL_GONE_MS);
    expect(p.noHumansDue(T0 + 10_000 + ALL_GONE_MS)).toBe(false);
  });

  it('a bankrupt human does not keep the room alive', () => {
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(1, 2, ['bankrupt', 'active', 'active']), T0);
    p.setConnected(1, false, T0);
    expect(p.noHumansDue(T0 + ALL_GONE_MS)).toBe(true);
  });
});

describe('SeatPresence: restore (#67 Risks)', () => {
  it('a seat taken for a drop waits the 30 s again; an idle seat stays substituted', () => {
    const p = new SeatPresence([0, 1], T0, [
      {
        seat: 0,
        budgetMs: 0,
        idleTurns: 0,
        turnsTotal: 0,
        turnsSubstituted: 0,
        substituted: 'disconnect',
      },
      {
        seat: 1,
        budgetMs: 0,
        idleTurns: 2,
        turnsTotal: 0,
        turnsSubstituted: 0,
        substituted: 'inactive',
      },
    ]);
    expect(p.control(0)).toBe('human');
    expect(p.control(1)).toBe('substitute');
    p.tick(T0 + SUBSTITUTE_AFTER_MS);
    expect(p.control(0)).toBe('substitute');
  });
});

describe('SeatPresence metrics (#74)', () => {
  it('a drop substitute is counted once, however many ticks follow', () => {
    const before = metrics.substitutions.get('disconnect');
    const p = new SeatPresence([0, 1], T0);
    p.observe(st(1, 2), T0);
    p.setConnected(1, false, T0);
    for (let t = 0; t <= 5; t++) p.tick(T0 + SUBSTITUTE_AFTER_MS + t * 1000);
    expect(metrics.substitutions.get('disconnect')).toBe(before + 1);
  });
});
