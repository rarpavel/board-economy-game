/** #96 D245: the L04 button quotes what the bot really accepts. */
import { project } from '@rollisle/engine';
import type { MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { own, started } from './helpers.test-util.ts';
import { cashQuote, swapQuote, type QuoteInput } from './quote.ts';
import type { BotLevel, Table } from './types.ts';

const quote = (s: MatchState, bot: SeatId, level: BotLevel, table: Table): QuoteInput => ({
  view: project(s, { kind: 'seat', seat: bot }),
  config: s.config,
  bot,
  level,
  table,
});

describe('cashQuote', () => {
  // Seat 0 (a person) holds 1 and 3 of group A (nominal 70); the bot at seat 1 holds the third, cell 4.
  const s = own(own(started(3), 0, [1, 3]), 1, [4]);

  it('easy bot: 1.2× the nominal, from a newcomer too', () => {
    expect(cashQuote(quote(s, 1, 'easy', { humans: [0], newcomers: [0] }), 0, 4)).toBe(84);
  });

  it('medium bot: 1.45×, to a person too; nothing for cash to a seat with a full group (spec §25 З100)', () => {
    expect(cashQuote(quote(s, 1, 'medium', { humans: [], newcomers: [] }), 0, 4)).toBe(102);
    expect(cashQuote(quote(s, 1, 'medium', { humans: [0], newcomers: [] }), 0, 4)).toBe(102);
    const owner = own(s, 0, [9, 10, 11]);
    expect(cashQuote(quote(owner, 1, 'medium', { humans: [0], newcomers: [] }), 0, 4)).toBeNull();
  });

  it('never above the 67% ceiling', () => {
    // 70 × 10 000 / 6 700 = 104.4 → 104: a bot asking more gets no cash button.
    const q = quote(s, 1, 'easy', { humans: [0], newcomers: [] });
    expect(cashQuote(q, 0, 4)).toBeLessThanOrEqual(104);
  });
});

describe('swapQuote', () => {
  it('medium bot in a duel trades object for object only: the piece that completes its own group', () => {
    // Person: 9, 10 of B and 13 of C; bot: 11 of B and 14, 15 of C.
    const d = own(own(started(2), 0, [9, 10, 13]), 1, [11, 14, 15]);
    const q = quote(d, 1, 'medium', { humans: [0], newcomers: [] });
    expect(cashQuote(q, 0, 11)).toBeNull();
    expect(swapQuote(q, 0, 11)).toBe(13);
  });

  it('no piece of a group the buyer is collecting, nothing outside the 67% rule', () => {
    const d = own(own(started(2), 0, [1, 3]), 1, [4]);
    expect(swapQuote(quote(d, 1, 'medium', { humans: [0], newcomers: [] }), 0, 4)).toBeNull();
  });
});
