/** Re-audit island 3 L1: own rolls and moves play at full speed whatever turn seat the queue last saw. */
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../events/eventQueue.ts';
import { actingSeat } from './boardEvents.ts';

const ev = (type: string, payload: object): GameEvent =>
  ({ type, payload }) as unknown as GameEvent;

describe('actingSeat', () => {
  it('names the seat of a roll, a move and a jump to «Затримка»', () => {
    expect(actingSeat(ev('DICE_ROLLED', { seat: 2, dice: [1, 2] }))).toBe(2);
    expect(actingSeat(ev('MOVED', { seat: 0, from: 1, to: 4, steps: 3 }))).toBe(0);
    expect(actingSeat(ev('JAILED', { seat: 3 }))).toBe(3);
  });

  it('leaves other events to the turn seat', () => {
    expect(actingSeat(ev('MONEY', { from: 1, to: 2, amount: 10, cause: 'rent' }))).toBeNull();
    expect(actingSeat(ev('TURN_STARTED', { seat: 1 }))).toBeNull();
  });
});
