/**
 * Spec §25 З360 (D620, D25 ✎; code audit r5 rules M2): how many cells of the asked cell's group each side holds is
 * part of the «same offer» items. A bot sells a group piece only to the one holding the other two (З100), so the one
 * who asked too early may ask the same again once it holds them.
 */
import {
  createRulesetConfig,
  type DomainEvent,
  type MatchState,
  type SeatId,
} from '@rollisle/engine';
import type { ClientIntent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { TradeGate } from './trade-gate.ts';

const config = createRulesetConfig(40, 3);
const none = { cash: 0, cells: [] as number[], jailPass: 0 as const };
// Group B = 9, 10, 11. Seat 0 asks seat 1 for 11 at 160 (value 110).
const offer = {
  id: 'o1',
  from: 0,
  to: 1,
  give: { ...none, cash: 160 },
  get: { ...none, cells: [11] },
};
const ask = {
  type: 'TRADE_OFFER',
  to: 1,
  give: { ...none, cash: 160 },
  get: { ...none, cells: [11] },
} as ClientIntent;

function state(owners: Record<number, number>, over: Record<string, unknown> = {}): MatchState {
  return {
    config,
    seats: [0, 1, 2].map((seat) => ({ seat, role: 'builder', jailPasses: 0 })),
    cells: Array.from({ length: 32 }, (_, index) => ({
      index,
      owner: owners[index] ?? null,
      level: 0,
      mortgage: null,
    })),
    interrupts: [],
    trades: {},
    ...over,
  } as unknown as MatchState;
}
const rejected = [
  { type: 'TRADE_REJECTED', payload: { offerId: 'o1', from: 0, to: 1 } } as unknown as DomainEvent,
];
const later = 60_000;

describe('the same offer again once the buyer holds more of the group (З360)', () => {
  const early = state({ 10: 0, 11: 1 });

  function closed(): TradeGate {
    const gate = new TradeGate(20_000, state({ 10: 0, 11: 1 }, { trades: { o1: offer } }));
    gate.observe(early, rejected, 1000);
    return gate;
  }

  it('stays refused while the buyer holds what it held', () => {
    expect(closed().refuses(early, 0 as SeatId, ask, later)).toBe(true);
  });

  it('is let through once the buyer holds another piece of the group', () => {
    expect(closed().refuses(state({ 9: 0, 10: 0, 11: 1 }), 0 as SeatId, ask, later)).toBe(false);
  });

  it('is let through once the seller holds another piece, not when a third seat took one', () => {
    expect(closed().refuses(state({ 9: 1, 10: 0, 11: 1 }), 0 as SeatId, ask, later)).toBe(false);
    expect(closed().refuses(state({ 9: 2, 10: 0, 11: 1 }), 0 as SeatId, ask, later)).toBe(true);
  });

  it('a change in another group does not lift it', () => {
    expect(closed().refuses(state({ 1: 0, 10: 0, 11: 1 }), 0 as SeatId, ask, later)).toBe(true);
  });
});
