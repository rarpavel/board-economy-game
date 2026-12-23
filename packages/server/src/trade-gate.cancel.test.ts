/**
 * Code audit r2 rules M2 and L2 (spec §25 З102/D362, З103/D363): a cancel cools the pair down for 5 s, and the
 * same-offer block remembers the pair's last closed offers, not only the latest one.
 */
import type { DomainEvent, MatchState, SeatId } from '@rollisle/engine';
import type { ClientIntent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { CANCEL_COOLDOWN_MS, CLOSED_PER_PAIR, TradeGate } from './trade-gate.ts';

const none = { cash: 0, cells: [] as number[], jailPass: 0 as 0 | 1 };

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

const offerOf = (id: string, cash: number, from = 0, to = 1) => ({
  id,
  from,
  to,
  give: { ...none, cash },
  get: { ...none, cells: [9] },
});
const intent = (cash: number, to = 1): ClientIntent =>
  ({
    type: 'TRADE_OFFER',
    to,
    give: { ...none, cash },
    get: { ...none, cells: [9] },
  }) as ClientIntent;
const ev = (type: string, o: { id: string; from: number; to: number }): DomainEvent[] => [
  { type, payload: { offerId: o.id, from: o.from, to: o.to } } as unknown as DomainEvent,
];

/** Opens `o` and closes it with `type` at `at`. */
function close(gate: TradeGate, o: ReturnType<typeof offerOf>, type: string, at: number): void {
  gate.observe(state({ trades: { [o.id]: o } }), [], at);
  gate.observe(state(), ev(type, o), at);
}

describe('a cancel cools the pair down for 5 s (M2)', () => {
  it('refuses a new offer to the same seat until 5 s have passed', () => {
    const gate = new TradeGate(20_000, state());
    close(gate, offerOf('o1', 200), 'TRADE_CANCELLED', 1000);
    expect(CANCEL_COOLDOWN_MS).toBe(5000);
    expect(gate.refuses(state(), 0 as SeatId, intent(300), 1000)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, intent(300), 5999)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, intent(300), 6000)).toBe(false);
  });

  it('only that pair and direction; not for the negotiator or a debtor in its own debt', () => {
    const gate = new TradeGate(20_000, state());
    close(gate, offerOf('o1', 200), 'TRADE_CANCELLED', 1000);
    expect(gate.refuses(state(), 0 as SeatId, intent(300, 2), 1000)).toBe(false);
    expect(gate.refuses(state(), 1 as SeatId, intent(300, 0), 1000)).toBe(false);
    const neg = new TradeGate(20_000, state());
    close(neg, offerOf('o2', 200, 2, 1), 'TRADE_CANCELLED', 1000);
    expect(neg.refuses(state(), 2 as SeatId, intent(300), 1000)).toBe(false);
    const debt = state({ interrupts: [{ kind: 'debt', debtor: 0 }] });
    expect(gate.refuses(debt, 0 as SeatId, intent(300), 1000)).toBe(false);
  });

  it('a cancel in the sender`s own debt leaves no cooldown (D48)', () => {
    const debt = { interrupts: [{ kind: 'debt', debtor: 0 }] };
    const o = offerOf('o1', 200);
    const gate = new TradeGate(20_000, state({ ...debt, trades: { o1: o } }));
    gate.observe(state(debt), ev('TRADE_CANCELLED', o), 1000);
    expect(gate.refuses(state(), 0 as SeatId, intent(300), 1000)).toBe(false);
  });

  it('does not shorten a running 20 s cooldown', () => {
    const gate = new TradeGate(20_000, state());
    close(gate, offerOf('o1', 200), 'TRADE_REJECTED', 1000);
    close(gate, offerOf('o2', 500), 'TRADE_CANCELLED', 2000);
    expect(gate.refuses(state(), 0 as SeatId, intent(900), 10_000)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, intent(900), 21_000)).toBe(false);
  });

  it('a cancelled offer does not block the same offer later', () => {
    const gate = new TradeGate(20_000, state());
    close(gate, offerOf('o1', 200), 'TRADE_CANCELLED', 1000);
    expect(gate.refuses(state(), 0 as SeatId, intent(200), 6000)).toBe(false);
  });

  it('«offer, cancel» in a loop: one offer per 5 s at most, not 5 per second', () => {
    const gate = new TradeGate(20_000, state());
    let sent = 0;
    for (let t = 0, id = 0; t < 60_000; t += 200) {
      if (gate.refuses(state(), 0 as SeatId, intent(200 + (id % 2) * 300), t)) continue;
      sent += 1;
      close(gate, offerOf(`o${++id}`, 200), 'TRADE_CANCELLED', t);
    }
    expect(sent).toBe(12);
  });
});

describe('the same-offer block remembers the last closed offers of the pair (L2)', () => {
  it('two sums in turn stay blocked while no item changed', () => {
    const gate = new TradeGate(20_000, state());
    close(gate, offerOf('a', 200), 'TRADE_REJECTED', 0);
    close(gate, offerOf('b', 240), 'TRADE_REJECTED', 30_000);
    expect(gate.refuses(state(), 0 as SeatId, intent(200), 60_000)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, intent(240), 60_000)).toBe(true);
    expect(gate.refuses(state(), 0 as SeatId, intent(300), 60_000)).toBe(false);
  });

  it('a changed item lifts the block of every remembered offer with it', () => {
    const gate = new TradeGate(20_000, state());
    close(gate, offerOf('a', 200), 'TRADE_REJECTED', 0);
    close(gate, offerOf('b', 240), 'TRADE_REJECTED', 30_000);
    const moved = state();
    (moved.cells[9] as { level: number }).level = 1;
    expect(gate.refuses(moved, 0 as SeatId, intent(200), 60_000)).toBe(false);
    expect(gate.refuses(moved, 0 as SeatId, intent(240), 60_000)).toBe(false);
  });

  it(`keeps at most ${CLOSED_PER_PAIR} per pair; the oldest goes first`, () => {
    const gate = new TradeGate(20_000, state());
    // Sums far enough apart that none is within ±10% of another.
    const sums = Array.from({ length: CLOSED_PER_PAIR + 1 }, (_, i) => 100 * 2 ** i);
    sums.forEach((cash, i) => close(gate, offerOf(`o${i}`, cash), 'TRADE_REJECTED', i * 30_000));
    const later = sums.length * 30_000;
    expect(gate.refuses(state(), 0 as SeatId, intent(sums[0] ?? 0), later)).toBe(false);
    for (const cash of sums.slice(1))
      expect(gate.refuses(state(), 0 as SeatId, intent(cash), later)).toBe(true);
  });
});
