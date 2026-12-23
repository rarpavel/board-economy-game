import { describe, expect, it } from 'vitest';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import { apply, inputFor, own, started } from './helpers.test-util.ts';
import { MEDIUM_DEFAULTS, type MediumParams, tradeIsProfitable } from './medium.ts';

// Board: A = cells 1, 3, 4 (70); B = 9, 10, 11 (110). Seat 1 holds A 1 and A 3 and asks for A 4.

const human = { humans: [2 as SeatId], newcomers: [] };
const bots = { humans: [], newcomers: [] };
// The #163 mode stays in the code; since spec §25 З100 (D360) the frozen config sells to anyone with 'always'.
const PARITY: MediumParams = { ...MEDIUM_DEFAULTS, groupCashSale: 'parityWithHumans' };

function sells(
  st: MatchState,
  give: { cash: number; cells: number[] },
  table = human,
  extra = 0,
): boolean {
  const s2 = apply(st, {
    type: 'TRADE_OFFER',
    by: 1,
    to: 0,
    give: { ...give, jailPass: 0 },
    get: { cash: extra, cells: [4], jailPass: 0 },
  } as Omit<Action, 'seq'>);
  const input = inputFor(s2, 0, { kind: 'tradeReply', offerId: s2.lastOfferId }, (v) => v, table);
  return tradeIsProfitable(input, s2.lastOfferId, PARITY);
}

describe('medium bot cash sale of a group piece, `parityWithHumans` mode (issue #163)', () => {
  const base = own(own(started(3), 0, [4, 9]), 1, [1, 3, 10]);

  it('with a human at the table, does not complete a group for cash while it has no more groups than the buyer', () => {
    expect(sells(base, { cash: 102, cells: [] })).toBe(false);
  });

  it('still sells object for object', () => {
    // B 10 is our second piece of B (×1.3 = 143) against 1.45 × 70 + 10 from us (67% rule) for A 4
    expect(sells(base, { cash: 0, cells: [10] }, human, 10)).toBe(true);
  });

  it('sells for cash when it holds more full groups than the buyer', () => {
    const ahead = own(base, 0, [9, 10, 11]);
    expect(sells(ahead, { cash: 102, cells: [] })).toBe(true);
  });

  it('at a table of bots only, sells for cash as before (spec §6, 1.45×)', () => {
    expect(sells(base, { cash: 102, cells: [] }, bots)).toBe(true);
  });
});
