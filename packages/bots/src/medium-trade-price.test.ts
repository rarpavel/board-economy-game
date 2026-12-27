import { describe, expect, it } from 'vitest';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import { BOTS_CONFIG } from './config.ts';
import { apply, inputFor, own, started } from './helpers.test-util.ts';
import { tradeIsProfitable } from './medium.ts';

// Code audit r3 rules L3 (spec §25 З192). Board: A = 1, 3, 4 (70); B = 9, 10, 11 (110);
// C = 13, 14, 15 (150). Seat 0 is the bot, seat 1 the buyer or seller, seat 2 a person.

const table = { humans: [1 as SeatId, 2 as SeatId], newcomers: [] };
const P = BOTS_CONFIG.intermediate;

function offer(
  st: MatchState,
  give: { cash: number; cells: number[] },
  get: { cash: number; cells: number[] },
): boolean {
  const s2 = apply(st, {
    type: 'TRADE_OFFER',
    by: 1,
    to: 0,
    give: { ...give, jailPass: 0 },
    get: { ...get, jailPass: 0 },
  } as Omit<Action, 'seq'>);
  const input = inputFor(s2, 0, { kind: 'tradeReply', offerId: s2.lastOfferId }, (v) => v, table);
  return tradeIsProfitable(input, s2.lastOfferId, P);
}

const withCash = (s: MatchState, seat: number, cash: number): MatchState => ({
  ...s,
  seats: s.seats.map((x) => (x.seat === seat ? { ...x, cash } : x)),
});

describe('L3: it keeps the buy reserve when it pays cash for a cell (З192)', () => {
  const base = own(started(3), 1, [13]);

  it('does not give its last cash for a lone cell', () => {
    const poor = withCash(base, 0, 150);
    expect(offer(poor, { cash: 0, cells: [13] }, { cash: 150, cells: [] })).toBe(false);
    const rich = withCash(base, 0, 150 + P.buyReserve);
    expect(offer(rich, { cash: 0, cells: [13] }, { cash: 150, cells: [] })).toBe(true);
  });

  it('still pays it all for the cell that completes its own group', () => {
    const pair = withCash(own(base, 0, [14, 15]), 0, 150);
    expect(offer(pair, { cash: 0, cells: [13] }, { cash: 150, cells: [] })).toBe(true);
  });
});
