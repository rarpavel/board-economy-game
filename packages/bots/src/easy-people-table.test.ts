import { describe, expect, it } from 'vitest';
import { project } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import { BOTS_CONFIG } from './config.ts';
import { easyAccepts } from './easy.ts';
import { apply, inputFor, own, started } from './helpers.test-util.ts';
import { cashQuote } from './quote.ts';
import type { Table } from './types.ts';

// Spec §25 З190, D450 (code audit r3 H1): at a table with two or more people the easy bot trades by the intermediate
// bot's rules; alone with one person, and in «Перша гра», it keeps the 1.2× rule.
// Board: A = 1, 3, 4 (70); B = 9, 10, 11 (110); C = 13, 14, 15 (150). Seat 0 (the bot) holds B 9.

const friends: Table = { humans: [1 as SeatId, 2 as SeatId], newcomers: [] };
const solo: Table = { humans: [1 as SeatId], newcomers: [] };

function accepts(st: MatchState, cash: number, table: Table): boolean {
  const s2 = apply(st, {
    type: 'TRADE_OFFER',
    by: 1,
    to: 0,
    give: { cash, cells: [], jailPass: 0 },
    get: { cash: 0, cells: [9], jailPass: 0 },
  } as Omit<Action, 'seq'>);
  const input = inputFor(s2, 0, { kind: 'tradeReply', offerId: s2.lastOfferId }, (v) => v, table);
  const o = s2.trades[s2.lastOfferId];
  if (o === undefined) throw new Error('no offer');
  return easyAccepts(input, o, BOTS_CONFIG.easy);
}

describe('the easy bot at a table with two or more people (spec §25 З190)', () => {
  const lone = own(started(3), 0, [9]);
  const pair = own(lone, 1, [10, 11]);

  it('no longer sells a group piece for 1.2× to a seat without the other two', () => {
    expect(accepts(lone, 132, solo)).toBe(true);
    expect(accepts(lone, 132, friends)).toBe(false);
    expect(accepts(lone, 164, friends)).toBe(false);
  });

  it('sells the third piece to the holder of the other two at the intermediate price, 1.45×', () => {
    expect(accepts(pair, 160, friends)).toBe(true);
    expect(accepts(pair, 159, friends)).toBe(false);
    expect(accepts(pair, 132, solo)).toBe(true);
  });

  it('not to a seat that already holds a full group', () => {
    const owner = own(pair, 1, [1, 3, 4]);
    expect(accepts(owner, 160, friends)).toBe(false);
    expect(accepts(owner, 132, solo)).toBe(true);
  });

  it('the L04 quote asks the same price the bot takes', () => {
    const q = (table: Table) =>
      cashQuote(
        {
          view: project(pair, { kind: 'seat', seat: 0 as SeatId }),
          config: pair.config,
          bot: 0 as SeatId,
          level: 'easy',
          table,
        },
        1 as SeatId,
        9,
      );
    expect(q(friends)).toBe(160);
    expect(q(solo)).toBe(132);
  });

  it('«Перша гра» keeps the 1.2× rule', () => {
    expect(accepts(lone, 132, { ...friends, firstGame: true })).toBe(true);
  });
});
