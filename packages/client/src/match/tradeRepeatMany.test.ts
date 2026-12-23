/** Code audit r2 rules L2 (spec §25 З103, D363): the draft knows the last closed offers to a seat, not only one. */
import { describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import type { State } from '../board/model.ts';
import { EMPTY_BUNDLE, type Draft } from './trade.ts';
import { CLOSED_PER_PAIR, isRepeat, noteClosed, settleClosed } from './tradeRepeat.ts';

type Cell = State['cells'][number];
const cell = (index: number, over: Partial<Cell> = {}): Cell =>
  ({ index, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null, ...over }) as Cell;

const offer = (id: number, cash: number) => ({
  id,
  version: 0,
  openedBeforeLimit: false,
  from: 0,
  to: 1,
  give: { cash, cells: [], jailPass: 0 },
  get: { cash: 0, cells: [2], jailPass: 0 },
  createdSeq: 3,
  ttlMs: 30000,
  pausedWhileBlocked: false,
});

function state(trades: Record<number, unknown> = {}, level: 0 | 1 = 0): State {
  return {
    status: 'playing',
    seats: [
      { seat: 0, cash: 5000, status: 'active', jailPasses: 0 },
      { seat: 1, cash: 300, status: 'active', jailPasses: 0 },
    ],
    cells: [cell(0), cell(1, { owner: 0 }), cell(2, { owner: 1, level })],
    trades,
  } as unknown as State;
}

const rejected = (id: number): WireEvent =>
  ({ type: 'TRADE_REJECTED', payload: { offerId: id, from: 0, to: 1 } }) as unknown as WireEvent;
const draft = (cash: number): Draft => ({
  from: 0,
  to: 1,
  give: { ...EMPTY_BUNDLE, cash },
  get: { ...EMPTY_BUNDLE, cells: [2] },
});

/** Rejects one offer per sum, each followed by the state after it, as the room sends them. */
function rejectAll(sums: readonly number[]) {
  let closed = {};
  sums.forEach((cash, i) => {
    closed = noteClosed(closed, state({ [i + 1]: offer(i + 1, cash) }), 0, [rejected(i + 1)]);
    closed = settleClosed(closed, state(), 0);
  });
  return closed;
}

describe('the same-offer hint remembers several closed offers (L2)', () => {
  it('two sums in turn both read as the same offer again', () => {
    const closed = rejectAll([100, 120]);
    expect(isRepeat(closed, state(), draft(100))).toBe(true);
    expect(isRepeat(closed, state(), draft(120))).toBe(true);
    expect(isRepeat(closed, state(), draft(150))).toBe(false);
  });

  it('a changed item lifts all of them and forgets them', () => {
    const closed = rejectAll([100, 120]);
    expect(isRepeat(closed, state({}, 1), draft(100))).toBe(false);
    expect(settleClosed(closed, state({}, 1), 0)).toEqual({});
  });

  it(`keeps the last ${CLOSED_PER_PAIR}, as the room does`, () => {
    const sums = Array.from({ length: CLOSED_PER_PAIR + 1 }, (_, i) => 100 * 2 ** i);
    const closed = rejectAll(sums);
    expect(isRepeat(closed, state(), draft(sums[0] ?? 0))).toBe(false);
    for (const cash of sums.slice(1)) expect(isRepeat(closed, state(), draft(cash))).toBe(true);
  });
});
