import { describe, expect, it } from 'vitest';
import { apply, roll, started } from './helpers.test-util.ts';
import { isLegal, legalOptions, minBid, pendingDecisions, toAction } from './legal.ts';
import { drawChance } from './sim/chance.ts';
import { seededRng } from './sim/rng.ts';
import type { Action } from '@rollisle/engine';

describe('pendingDecisions', () => {
  it('asks the seat to move for its preRoll, then awaitBuy after landing on a free property', () => {
    let s = started();
    expect(pendingDecisions(s)).toEqual([
      { seat: 0, decision: { kind: 'turn', phase: 'preRoll' } },
    ]);
    s = roll(s, 0, 1, 2); // cell 3: property A
    expect(pendingDecisions(s)).toEqual([
      { seat: 0, decision: { kind: 'turn', phase: 'awaitBuy' } },
    ]);
  });

  it('asks every eligible bidder but the leader during an auction', () => {
    let s = roll(started(3), 0, 1, 2);
    s = apply(s, { type: 'DECLINE_BUY', by: 0 } as Omit<Action, 'seq'>);
    expect(pendingDecisions(s).map((p) => p.seat)).toEqual([0, 1, 2]);
    const b = minBid(s);
    expect(b).toEqual({ amount: 35, expectedHigh: null });
    s = apply(s, { type: 'BID', by: 1, amount: 35, expectedHigh: null } as Omit<Action, 'seq'>);
    expect(pendingDecisions(s).map((p) => p.seat)).toEqual([0, 2]);
    expect(minBid(s)).toEqual({ amount: 39, expectedHigh: 35 });
  });

  it('is empty when only the room can act (finished, mini-deck reveal)', () => {
    const s = started();
    expect(pendingDecisions({ ...s, roundStart: true })).toEqual([]);
    expect(pendingDecisions({ ...s, status: 'finished' })).toEqual([]);
  });
});

describe('legalOptions', () => {
  it('lists only intents the engine accepts, safe default first', () => {
    let s = started();
    expect(legalOptions(s, 0, { kind: 'turn', phase: 'preRoll' })).toEqual([{ type: 'ROLL' }]);
    s = roll(s, 0, 1, 2);
    expect(legalOptions(s, 0, { kind: 'turn', phase: 'awaitBuy' })).toEqual([
      { type: 'DECLINE_BUY' },
      { type: 'BUY' },
    ]);
    expect(isLegal(s, 1, { type: 'BUY' })).toBe(false);
    for (const i of legalOptions(s, 0, { kind: 'turn', phase: 'awaitBuy' }))
      expect(isLegal(s, 0, i)).toBe(true);
  });
});

describe('toAction', () => {
  it('fills the room fields: seq, seat, dice and spare for ROLL, the action id for a basket', () => {
    const c = drawChance(seededRng(7), started().config);
    expect(toAction({ type: 'ROLL' }, 1, 9, c)).toEqual({
      type: 'ROLL',
      seq: 9,
      by: 1,
      dice: c.dice,
      spare: c.spare,
    });
    expect(toAction({ type: 'BUILD_BASKET', cells: [1, 3] }, 0, 3, c)).toEqual({
      type: 'BUILD_BASKET',
      cells: [1, 3],
      seq: 3,
      by: 0,
      clientActionId: c.actionId,
    });
    expect(toAction({ type: 'END_TURN' }, 0, 4, c)).toEqual({ type: 'END_TURN', seq: 4, by: 0 });
    expect(c.spare.deckOrder).toHaveLength(20);
    expect(new Set(c.spare.deckOrder).size).toBe(20);
  });
});
