import { describe, expect, it } from 'vitest';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import { apply, inputFor, own, started } from './helpers.test-util.ts';
import { MEDIUM_DEFAULTS, type MediumParams, tradeIsProfitable } from './medium.ts';

// D270 (spec §25 З9, code audit r1 H2). Board: A = cells 1, 3, 4 (70); B = 9, 10, 11 (110).
// Seat 0 (the bot) holds B 9; seat 1 holds B 10, B 11 and asks for B 9 (bot price 1.45 × 110 = 160).

const human = { humans: [1 as SeatId], newcomers: [] };
const bots = { humans: [], newcomers: [] };
// The D270 parameters (config 1.2.0); the frozen config since spec §25 З100 (D360) is checked in medium-group-sale.test.ts.
const D270: MediumParams = {
  ...MEDIUM_DEFAULTS,
  groupCashSale: 'parityWithHumans',
  noSaleToGroupOwner: false,
  swapCoverBp: 6700,
};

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
    get: { cash: extra, cells: [9], jailPass: 0 },
  } as Omit<Action, 'seq'>);
  const input = inputFor(s2, 0, { kind: 'tradeReply', offerId: s2.lastOfferId }, (v) => v, table);
  return tradeIsProfitable(input, s2.lastOfferId, D270);
}

describe('medium bot with the D270 parameters: a junk cell on top of cash is a cash sale', () => {
  const three = own(own(started(3), 0, [9]), 1, [1, 10, 11]);
  const duel = own(own(started(2), 0, [9]), 1, [1, 10, 11]);

  it('with a human at the table, a cheap cell plus cash does not pass the cash-sale rule (#163)', () => {
    // A 1 (70) covers 44% of 160: the offer is cash in disguise, and the bot holds no more groups than the buyer.
    expect(sells(three, { cash: 90, cells: [1] })).toBe(false);
  });

  it('in a duel, a cheap cell plus cash is no swap (D96)', () => {
    expect(sells(duel, { cash: 90, cells: [1] }, bots)).toBe(false);
  });

  it('a cell that covers at least 67% of the price is still a swap', () => {
    // C 13 (150) covers 94% of 160; 10 in cash makes up the price.
    const withC = own(three, 1, [13]);
    expect(sells(withC, { cash: 10, cells: [13] })).toBe(true);
    expect(sells(own(duel, 1, [13]), { cash: 10, cells: [13] }, bots)).toBe(true);
  });

  it('a cell that completes one of our groups is a swap when that group is at least as dear', () => {
    // The bot holds A 3 and A 4: A 1 completes its A (70), but the buyer gets B (110), so it stays a cash sale.
    expect(sells(own(three, 0, [3, 4]), { cash: 90, cells: [1] })).toBe(false);
    expect(sells(own(duel, 0, [3, 4]), { cash: 90, cells: [1] }, bots)).toBe(false);
    // The bot holds C 14 and C 15: C 13 completes its C (150) for the buyer's B, so both get a group.
    const c = own(own(three, 0, [14, 15]), 1, [13]);
    expect(sells(c, { cash: 10, cells: [13] })).toBe(true);
    expect(sells(own(own(duel, 0, [14, 15]), 1, [13]), { cash: 10, cells: [13] }, bots)).toBe(true);
    // Mortgaged, C 13 is worth 60 (under 67% of 160) and still completes the bot's C: a swap, cash makes up the rest.
    const mortgaged = (st: MatchState): MatchState => ({
      ...st,
      cells: st.cells.map((x) =>
        x.index === 13 ? { ...x, mortgage: { principal: 75, feePaid: false } } : x,
      ),
    });
    expect(sells(mortgaged(c), { cash: 100, cells: [13] })).toBe(true);
    expect(sells(mortgaged(own(three, 1, [13])), { cash: 100, cells: [13] })).toBe(false);
  });

  it('at a table of bots only, cash plus a cheap cell still sells as before (spec §6, 1.45×)', () => {
    expect(sells(three, { cash: 90, cells: [1] }, bots)).toBe(true);
  });
});
