/** Issue 100 `trade_result`: source and result of each closed offer, for its sender. */
import type { DomainEvent, MatchState, SeatId } from '@rollisle/engine';
import type { HintMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { TradeResults } from './trade-results.ts';

const s0 = 0 as SeatId;
const s1 = 1 as SeatId;
const s2 = 2 as SeatId;

function state(
  trades: Record<number, { cells: number[] }>,
  debtor: SeatId | null = null,
): MatchState {
  return {
    trades: Object.fromEntries(
      Object.entries(trades).map(([id, t]) => [
        id,
        { get: { cash: 0, cells: t.cells, jailPass: 0 } },
      ]),
    ),
    interrupts: debtor === null ? [] : [{ kind: 'debt', debtor }],
  } as unknown as MatchState;
}

const ev = (type: string, payload: object) => ({ type, payload }) as unknown as DomainEvent;
const l04 = (target: number, cell: number): HintMessage =>
  ({
    type: 'hint',
    concept: 'L04',
    params: { button: { kind: 'cash', target, cell, amount: 50 } },
  }) as HintMessage;

describe('TradeResults', () => {
  it('an offer that follows the L04 button is hint_L04, once; others are manual', () => {
    const t = new TradeResults();
    t.noteHints(new Map([[s0, [l04(1, 3)]]]));
    expect(
      t.observe(state({ 1: { cells: [3] } }), [
        ev('TRADE_OFFERED', { offerId: 1, from: s0, to: s1 }),
      ]),
    ).toEqual([]);
    expect(t.observe(state({}), [ev('TRADE_ACCEPTED', { from: s0, to: s1 })])).toEqual([
      { seat: s0, to: s1, source: 'hint_L04', result: 'accepted' },
    ]);
    t.observe(state({ 2: { cells: [3] } }), [
      ev('TRADE_OFFERED', { offerId: 2, from: s0, to: s1 }),
    ]);
    expect(t.observe(state({}), [ev('TRADE_REJECTED', { offerId: 2, from: s0, to: s1 })])).toEqual([
      { seat: s0, to: s1, source: 'manual', result: 'declined' },
    ]);
  });

  it('another target or cell is manual; a debtor is debt', () => {
    const t = new TradeResults();
    t.noteHints(new Map([[s0, [l04(1, 3)]]]));
    t.observe(state({ 1: { cells: [5] } }), [
      ev('TRADE_OFFERED', { offerId: 1, from: s0, to: s1 }),
    ]);
    t.observe(state({ 2: { cells: [3] } }, s2), [
      ev('TRADE_OFFERED', { offerId: 2, from: s2, to: s1 }),
    ]);
    expect(
      t.observe(state({}), [
        ev('TRADE_EXPIRED', { offerId: 1, from: s0, to: s1 }),
        ev('TRADE_CANCELLED', { offerId: 2, from: s2, to: s1 }),
      ]),
    ).toEqual([
      { seat: s0, to: s1, source: 'manual', result: 'expired' },
      { seat: s2, to: s1, source: 'debt', result: 'cancelled' },
    ]);
  });

  it('a counter closes the offer as countered and opens one for the other side', () => {
    const t = new TradeResults();
    t.observe(state({ 1: { cells: [] } }), [ev('TRADE_OFFERED', { offerId: 1, from: s0, to: s1 })]);
    expect(
      t.observe(state({ 2: { cells: [] } }), [
        ev('TRADE_COUNTERED', { offerId: 2, replaces: 1, from: s1, to: s0 }),
      ]),
    ).toEqual([{ seat: s0, to: s1, source: 'manual', result: 'countered' }]);
    expect(
      t.observe(state({}), [
        ev('TRADE_CLOSED', { offerId: 2, from: s1, to: s0, reason: 'conflict' }),
      ]),
    ).toEqual([{ seat: s1, to: s0, source: 'manual', result: 'cancelled' }]);
  });
});
