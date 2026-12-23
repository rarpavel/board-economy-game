import { describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import type { State } from '../board/model.ts';
import { EMPTY_BUNDLE, type Draft } from './trade.ts';
import { isRepeat, noteClosed, settleClosed } from './tradeRepeat.ts';

type Cell = State['cells'][number];
const cell = (index: number, over: Partial<Cell> = {}): Cell =>
  ({ index, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null, ...over }) as Cell;

const offer = {
  id: 7,
  version: 0,
  openedBeforeLimit: false,
  from: 0,
  to: 1,
  give: { cash: 100, cells: [], jailPass: 0 },
  get: { cash: 0, cells: [2], jailPass: 0 },
  createdSeq: 3,
  ttlMs: 30000,
  pausedWhileBlocked: false,
};

function state(over: Record<string, unknown> = {}): State {
  return {
    status: 'playing',
    seats: [
      { seat: 0, cash: 500, status: 'active', jailPasses: 0 },
      { seat: 1, cash: 300, status: 'active', jailPasses: 0 },
    ],
    cells: [cell(0), cell(1, { owner: 0 }), cell(2, { owner: 1 })],
    trades: { 7: offer },
    ...over,
  } as unknown as State;
}

const ev = (type: string, from = 0): WireEvent =>
  ({ type, payload: { offerId: 7, from, to: 1 } }) as unknown as WireEvent;

const draft = (cash: number, cells: number[] = [2]): Draft => ({
  from: 0,
  to: 1,
  give: { ...EMPTY_BUNDLE, cash },
  get: { ...EMPTY_BUNDLE, cells },
});

describe('the same rejected offer again (scenario audit r1 group 2 H1)', () => {
  const closed = noteClosed({}, state(), 0, [ev('TRADE_REJECTED')]);

  it('flags the same items with each sum within ±10%', () => {
    expect(isRepeat(closed, state({ trades: {} }), draft(100))).toBe(true);
    expect(isRepeat(closed, state({ trades: {} }), draft(110))).toBe(true);
    expect(isRepeat(closed, state({ trades: {} }), draft(90))).toBe(true);
  });

  it('lets through a sum more than 10% away or other cells', () => {
    expect(isRepeat(closed, state({ trades: {} }), draft(111))).toBe(false);
    expect(isRepeat(closed, state({ trades: {} }), draft(89))).toBe(false);
    expect(isRepeat(closed, state({ trades: {} }), draft(100, []))).toBe(false);
  });

  it('lets it through once an item changed', () => {
    const mortgaged = state({
      trades: {},
      cells: [
        cell(0),
        cell(1, { owner: 0 }),
        cell(2, { owner: 1, mortgage: { principal: 50, feePaid: false } }),
      ],
    });
    expect(isRepeat(closed, mortgaged, draft(100))).toBe(false);
  });

  it('remembers expired offers too, but not others’ offers or cancels', () => {
    expect(noteClosed({}, state(), 0, [ev('TRADE_EXPIRED')])[1]).toBeDefined();
    expect(noteClosed({}, state(), 0, [ev('TRADE_CANCELLED')])).toEqual({});
    expect(noteClosed({}, state(), 1, [ev('TRADE_REJECTED')])).toEqual({});
  });

  it('only checks the draft to the same seat', () => {
    expect(isRepeat(closed, state({ trades: {} }), { ...draft(100), to: 2 as Draft['to'] })).toBe(
      false,
    );
  });

  const mortgagedCell = cell(2, { owner: 1, mortgage: { principal: 50, feePaid: false } });

  it('reads the items from the state after the closing events, as the room does', () => {
    // The bot rejects and mortgages the cell in one push: the room still refuses the same offer.
    const after = state({ trades: {}, cells: [cell(0), cell(1, { owner: 0 }), mortgagedCell] });
    const settled = settleClosed(closed, after, 0);
    expect(isRepeat(settled, after, draft(100))).toBe(true);
  });

  it('forgets a settled offer once an item changed, so it never blocks what the room allows', () => {
    const settled = settleClosed(closed, state({ trades: {} }), 0);
    const changed = state({ trades: {}, cells: [cell(0), cell(1, { owner: 0 }), mortgagedCell] });
    const forgot = settleClosed(settled, changed, 0);
    expect(forgot).toEqual({});
    expect(isRepeat(forgot, state({ trades: {} }), draft(100))).toBe(false);
    expect(settleClosed(settled, state({ trades: {} }), 0)).toBe(settled);
  });
});
