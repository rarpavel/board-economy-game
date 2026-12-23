/**
 * D25, D161, D231, edge-cases 13: the room's trade cooldown and the «same offer» block.
 */
import type { DomainEvent, MatchState, SeatId } from '@rollisle/engine';
import type { ClientIntent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { TradeGate } from './trade-gate.ts';

const none: { cash: number; cells: number[]; jailPass: 0 | 1 } = {
  cash: 0,
  cells: [],
  jailPass: 0,
};
interface Offer {
  id: string;
  from: number;
  to: number;
  give: typeof none;
  get: typeof none;
}
const offer: Offer = {
  id: 'o1',
  from: 0,
  to: 1,
  give: { ...none, cash: 200 },
  get: { ...none, cells: [9] },
};

function state(over: Record<string, unknown> = {}): MatchState {
  return {
    seats: [
      { seat: 0, role: 'builder', jailPasses: 0 },
      { seat: 1, role: 'logist', jailPasses: 0 },
      { seat: 2, role: 'negotiator', jailPasses: 0 },
    ],
    cells: Array.from({ length: 32 }, (_, index) => ({
      index,
      owner: index === 9 ? 1 : null,
      level: 0,
      mortgage: null,
    })),
    interrupts: [],
    trades: {},
    ...over,
  } as unknown as MatchState;
}
const closedBy = (type: 'TRADE_REJECTED' | 'TRADE_EXPIRED', o = offer): DomainEvent[] => [
  { type, payload: { offerId: o.id, from: o.from, to: o.to } } as unknown as DomainEvent,
];
const again = (cash = 200, to = 1): ClientIntent =>
  ({
    type: 'TRADE_OFFER',
    to,
    give: { ...none, cash },
    get: { ...none, cells: [9] },
  }) as ClientIntent;
const other: ClientIntent = {
  type: 'TRADE_OFFER',
  to: 1,
  give: { ...none, cash: 500 },
  get: { ...none, cells: [9] },
} as ClientIntent;

/** A gate that saw `offer` open and then closed at t = 1000. */
function closedGate(type: 'TRADE_REJECTED' | 'TRADE_EXPIRED' = 'TRADE_REJECTED'): TradeGate {
  const gate = new TradeGate(20_000, state({ trades: { o1: offer } }));
  gate.observe(state(), closedBy(type), 1000);
  return gate;
}

describe('trade cooldown (20 s to the same seat)', () => {
  it.each(['TRADE_REJECTED', 'TRADE_EXPIRED'] as const)('after %s', (type) => {
    const gate = closedGate(type);
    expect(gate.refuses(state(), 0 as SeatId, other, 1000)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, other, 20_999)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, other, 21_000)).toBe(false);
  });

  it('only that pair and that direction', () => {
    const gate = closedGate();
    const toThird = { ...other, to: 2 } as ClientIntent;
    expect(gate.refuses(state(), 0 as SeatId, toThird, 1000)).toBe(false);
    expect(gate.refuses(state(), 1 as SeatId, { ...other, to: 0 } as ClientIntent, 1000)).toBe(
      false,
    );
  });

  it('not for the negotiator, nor for a debtor in its own debt', () => {
    const gate = new TradeGate(20_000, state());
    gate.observe(state(), closedBy('TRADE_REJECTED', { ...offer, from: 2 }), 1000);
    expect(gate.refuses(state(), 2 as SeatId, other, 1000)).toBe(false);
    const debt = state({ interrupts: [{ kind: 'debt', debtor: 0 }] });
    expect(closedGate().refuses(debt, 0 as SeatId, other, 1000)).toBe(false);
    const othersDebt = state({ interrupts: [{ kind: 'debt', debtor: 1 }] });
    expect(closedGate().refuses(othersDebt, 0 as SeatId, other, 1000)).toBe(true);
  });

  it('an offer that ran out in the sender`s own debt leaves no cooldown (D48)', () => {
    const debt = { interrupts: [{ kind: 'debt', debtor: 0 }] };
    const gate = new TradeGate(20_000, state({ ...debt, trades: { o1: offer } }));
    gate.observe(state(debt), closedBy('TRADE_EXPIRED'), 1000);
    expect(gate.refuses(state(), 0 as SeatId, other, 2000)).toBe(false);
  });

  // З102 (D362): a cancel cools the pair down for 5 s only; see trade-gate.cancel.test.ts.
  it('a cancelled offer starts no 20 s cooldown; other actions pass', () => {
    const gate = new TradeGate(20_000, state({ trades: { o1: offer } }));
    gate.observe(
      state(),
      [
        {
          type: 'TRADE_CANCELLED',
          payload: { offerId: 'o1', from: 0, to: 1 },
        } as unknown as DomainEvent,
      ],
      1000,
    );
    expect(gate.refuses(state(), 0 as SeatId, again(), 6000)).toBe(false);
    expect(closedGate().refuses(state(), 0 as SeatId, { type: 'ROLL' }, 1000)).toBe(false);
  });
});

describe('the same offer again (same items, cash ±10%)', () => {
  const later = 60_000;

  it('is refused after the cooldown while no item changed', () => {
    const gate = closedGate();
    expect(gate.refuses(state(), 0 as SeatId, again(200), later)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, again(220), later)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, again(180), later)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, again(221), later)).toBe(false);
    expect(gate.refuses(state(), 0 as SeatId, again(179), later)).toBe(false);
  });

  it('holds for the negotiator too', () => {
    const gate = new TradeGate(20_000, state({ trades: { o1: { ...offer, from: 2 } } }));
    gate.observe(state(), closedBy('TRADE_REJECTED', { ...offer, from: 2 }), 1000);
    expect(gate.refuses(state(), 2 as SeatId, again(200), 1000)).toBe(true);
    expect(gate.refuses(state(), 2 as SeatId, again(300), 1000)).toBe(false);
  });

  it('opens when an item of the offer changes', () => {
    const gate = closedGate();
    const cells = state().cells.map((c) =>
      c.index === 9 ? { ...c, mortgage: { received: 50 } } : c,
    );
    const mortgaged = state({ cells });
    expect(gate.refuses(mortgaged, 0 as SeatId, again(200), later)).toBe(false);
    // The block is gone for good, not only while the item differs.
    expect(gate.refuses(state(), 0 as SeatId, again(200), later)).toBe(false);
  });

  it('a counter with the closed offer`s items is refused, another one passes', () => {
    // Seat 1 countered seat 0 before: its offer 1>0 (gives cell 9, gets 200) was rejected.
    const mine: Offer = {
      id: 'o2',
      from: 1,
      to: 0,
      give: { ...none, cells: [9] },
      get: { ...none, cash: 200 },
    };
    const gate = new TradeGate(20_000, state({ trades: { o2: mine } }));
    gate.observe(state(), closedBy('TRADE_REJECTED', mine), 1000);
    const open = state({ trades: { o3: { ...offer, id: 'o3' } } });
    const counter = (cash: number): ClientIntent =>
      ({
        type: 'TRADE_COUNTER',
        offerId: 'o3',
        expectedVersion: 0,
        give: { ...none, cells: [9] },
        get: { ...none, cash },
      }) as unknown as ClientIntent;
    // D161: the cooldown is not asked of a counter, the «same offer» block is.
    expect(gate.refuses(open, 1 as SeatId, counter(210), 1000)).toBe(true);
    expect(gate.refuses(open, 1 as SeatId, counter(300), 1000)).toBe(false);
  });
});
