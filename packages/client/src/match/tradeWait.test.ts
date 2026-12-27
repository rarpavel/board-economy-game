/** Code audit r3 rules M1 (spec §25 З191): the client's mirror of the room's waits before a new offer. */
import { describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import type { State } from '../board/model.ts';
import { CANCEL_WAIT_MS, CLOSED_WAIT_MS, noteSent, noteWaits, waitEnds } from './tradeWait.ts';

const ev = (type: string, from = 0, to = 1): WireEvent =>
  ({ type, payload: { offerId: 7, from, to } }) as unknown as WireEvent;

function state(role = 'logist', interrupts: unknown[] = []): State {
  return {
    seats: [
      { seat: 0, role, status: 'active', jailPasses: 0 },
      { seat: 1, role: 'builder', status: 'active', jailPasses: 0 },
    ],
    interrupts,
    trades: {},
  } as unknown as State;
}

describe('noteWaits', () => {
  it('20 s after a rejection or a run-out offer, 5 s after an own cancel', () => {
    expect(noteWaits({}, state(), 0, [ev('TRADE_REJECTED')], 4)).toEqual({
      1: { ms: CLOSED_WAIT_MS, seq: 4 },
    });
    expect(noteWaits({}, state(), 0, [ev('TRADE_EXPIRED')], 4)[1]?.ms).toBe(20_000);
    expect(noteWaits({}, state(), 0, [ev('TRADE_CANCELLED')], 4)[1]?.ms).toBe(CANCEL_WAIT_MS);
  });

  it('nothing for others’ offers, accepted ones, the negotiator or a debtor in its own debt', () => {
    const none = {};
    expect(noteWaits(none, state(), 0, [ev('TRADE_REJECTED', 1, 0)], 4)).toBe(none);
    expect(noteWaits(none, state(), 0, [ev('TRADE_ACCEPTED')], 4)).toBe(none);
    expect(noteWaits(none, state('negotiator'), 0, [ev('TRADE_REJECTED')], 4)).toBe(none);
    const debt = state('logist', [{ kind: 'debt', debtor: 0 }]);
    expect(noteWaits(none, debt, 0, [ev('TRADE_REJECTED')], 4)).toBe(none);
  });
});

describe('waitEnds', () => {
  it('times a wait from when it is first seen and keeps it', () => {
    const w = { 1: { ms: 20_000, seq: 4 } };
    const first = waitEnds(w, new Map(), 1000);
    expect(first.get(1)).toEqual({ seq: 4, at: 21_000 });
    expect(waitEnds(w, first, 9000).get(1)).toEqual({ seq: 4, at: 21_000 });
  });

  it('a cancel does not shorten a longer wait that still runs', () => {
    const held = new Map([[1 as const, { seq: 4, at: 21_000 }]]);
    expect(waitEnds({ 1: { ms: 5000, seq: 6 } }, held, 2000).get(1)).toEqual({
      seq: 6,
      at: 21_000,
    });
  });
});

describe('noteWaits in one batch', () => {
  it('a rejection and a cancel to the same seat keep the longer wait', () => {
    const w = noteWaits({}, state(), 0, [ev('TRADE_REJECTED'), ev('TRADE_CANCELLED')], 4);
    expect(w[1]).toEqual({ ms: CLOSED_WAIT_MS, seq: 4 });
  });
});

describe('noteSent', () => {
  it("notes this seat's offers and counters by receiver, nothing else", () => {
    const counter = {
      type: 'TRADE_COUNTERED',
      payload: { offerId: 8, replaces: 7, from: 0, to: 2 },
    } as unknown as WireEvent;
    expect(noteSent({}, 0, [ev('TRADE_OFFERED'), counter], 9)).toEqual({ 1: 9, 2: 9 });
    expect(noteSent({}, 0, [ev('TRADE_OFFERED', 1, 0), ev('TRADE_REJECTED')], 9)).toEqual({});
    expect(noteSent({}, null, [ev('TRADE_OFFERED')], 9)).toEqual({});
  });
});
