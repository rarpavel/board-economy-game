import { describe, expect, it } from 'vitest';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import { BOTS_CONFIG } from './config.ts';
import { apply, inputFor, own, started } from './helpers.test-util.ts';
import { tradeIsProfitable } from './medium.ts';

// Spec §25 З100, D360 (code audit r2 H1, H2): the frozen medium and intermediate bots.
// Board: A = 1, 3, 4 (70); B = 9, 10, 11 (110); C = 13, 14, 15 (150); D = 17, 19, 20 (190).
// Seat 0 (the bot) holds B 9; seat 1 holds B 10, B 11 and asks for B 9 (bot price 1.45 × 110 = 160).

const human = { humans: [1 as SeatId], newcomers: [] };

function sells(
  st: MatchState,
  give: { cash: number; cells: number[] },
  level: 'medium' | 'intermediate' = 'medium',
): boolean {
  const s2 = apply(st, {
    type: 'TRADE_OFFER',
    by: 1,
    to: 0,
    give: { ...give, jailPass: 0 },
    get: { cash: 0, cells: [9], jailPass: 0 },
  } as Omit<Action, 'seq'>);
  const input = inputFor(s2, 0, { kind: 'tradeReply', offerId: s2.lastOfferId }, (v) => v, human);
  return tradeIsProfitable(input, s2.lastOfferId, BOTS_CONFIG[level]);
}

describe('medium and intermediate bots sell a group piece to a person (spec §25 З100)', () => {
  const three = own(own(started(3), 0, [9]), 1, [10, 11]);
  const duel = own(own(started(2), 0, [9]), 1, [10, 11]);

  it('for 1.45× in cash, though neither side holds a group yet', () => {
    for (const level of ['medium', 'intermediate'] as const) {
      expect(sells(three, { cash: 160, cells: [] }, level)).toBe(true);
      expect(sells(three, { cash: 159, cells: [] }, level)).toBe(false);
    }
  });

  it('not to a seat that already holds a full group, not even object for object', () => {
    const owner = own(three, 1, [1, 3, 4, 13]);
    expect(sells(owner, { cash: 160, cells: [] })).toBe(false);
    expect(sells(owner, { cash: 10, cells: [13] })).toBe(false);
  });

  it('in a duel, a cell worth less than the price plus cash is a cash sale, so no (D96)', () => {
    // C 13 (150) covers 94% of 160: a swap under D270, a cash sale now. A single cell that covers 160 in full would
    // break the 67% rule against B 9 (110), so in a duel the bot swaps only for a piece of its own group.
    expect(sells(own(duel, 1, [13]), { cash: 10, cells: [13] })).toBe(false);
  });

  it('in a duel, a cell that completes one of its own groups, at least as dear, is still a swap', () => {
    const c = own(own(duel, 0, [14, 15]), 1, [13]);
    expect(sells(c, { cash: 10, cells: [13] })).toBe(true);
  });
});
