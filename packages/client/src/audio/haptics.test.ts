import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../events/eventQueue.ts';
import { hapticFor } from './cues.ts';
import { BUY_HAPTIC_MS, RENT_HAPTIC_MS } from './engine.ts';

const ME = 0;

describe('money buzz (redesign G1)', () => {
  it('buzzes 20 ms for my purchase and my won auction, 30 ms for rent I pay', () => {
    expect(BUY_HAPTIC_MS).toBe(20);
    expect(RENT_HAPTIC_MS).toBe(30);
    const bought: GameEvent = {
      type: 'PROPERTY_BOUGHT',
      payload: { seat: ME, cell: 3, price: 100 },
    };
    const won: GameEvent = { type: 'AUCTION_CLOSED', payload: { cell: 3, winner: ME, amount: 80 } };
    const rent: GameEvent = {
      type: 'MONEY',
      payload: { from: ME, to: 1, amount: 40, cause: 'rent' },
    };
    expect(hapticFor(bought, ME)).toBe(BUY_HAPTIC_MS);
    expect(hapticFor(won, ME)).toBe(BUY_HAPTIC_MS);
    expect(hapticFor(rent, ME)).toBe(RENT_HAPTIC_MS);
  });

  it('stays still for others, for rent I receive, for other payments and for a spectator', () => {
    const bought: GameEvent = {
      type: 'PROPERTY_BOUGHT',
      payload: { seat: 1, cell: 3, price: 100 },
    };
    const income: GameEvent = {
      type: 'MONEY',
      payload: { from: 1, to: ME, amount: 40, cause: 'rent' },
    };
    const tax: GameEvent = {
      type: 'MONEY',
      payload: { from: ME, to: null, amount: 40, cause: 'tax' },
    };
    const mine: GameEvent = { type: 'PROPERTY_BOUGHT', payload: { seat: ME, cell: 3, price: 100 } };
    expect(hapticFor(bought, ME)).toBeNull();
    expect(hapticFor(income, ME)).toBeNull();
    expect(hapticFor(tax, ME)).toBeNull();
    expect(hapticFor(mine, null)).toBeNull();
  });
});
