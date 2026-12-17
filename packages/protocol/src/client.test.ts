import { SYSTEM_ACTION_TYPES } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import {
  ActionEnvelope,
  BOARD_SIZE,
  JoinOptions,
  MAX_FRAME_BYTES,
  MAX_TRADE_CELLS_PER_SIDE,
} from './index.ts';

const id = '3b241101-e2bb-4255-8caf-4136c566a962';
const env = (action: unknown, extra: Record<string, unknown> = {}): unknown => ({
  clientActionId: id,
  seatId: 2,
  action,
  ...extra,
});
const ok = (msg: unknown): boolean => ActionEnvelope.safeParse(msg).success;
const bundle = { cash: 0, cells: [], jailPass: 0 };

describe('ActionEnvelope (ADR 0003 §2)', () => {
  it('accepts every player intent', () => {
    const intents: unknown[] = [
      { type: 'PICK_ROLE', role: 'logist' },
      { type: 'ROLL' },
      { type: 'JAIL_PAY' },
      { type: 'JAIL_USE_PASS' },
      { type: 'BUY' },
      { type: 'DECLINE_BUY' },
      { type: 'BID', amount: 250, expectedHigh: null },
      { type: 'BID', amount: 260, expectedHigh: 250 },
      { type: 'AUCTION_PASS' },
      { type: 'BUILD', cell: 1 },
      { type: 'BUILD_BASKET', cells: [1, 3, 4] },
      { type: 'SELL_UPGRADE', cell: 31 },
      { type: 'MORTGAGE', cell: 0 },
      { type: 'REDEEM', cell: 5 },
      { type: 'END_TURN' },
      { type: 'TRADE_OFFER', to: 4, give: { cash: 100, cells: [1], jailPass: 1 }, get: bundle },
      { type: 'TRADE_COUNTER', offerId: 1, expectedVersion: 0, give: bundle, get: bundle },
      { type: 'TRADE_CANCEL', offerId: 7 },
      { type: 'TRADE_ACCEPT', offerId: 7, expectedVersion: 3 },
      { type: 'TRADE_REJECT', offerId: 7 },
      { type: 'DEBT_PAY' },
      { type: 'DECLARE_BANKRUPTCY' },
      { type: 'FORFEIT' },
      { type: 'CARD_CHOOSE', option: 1 },
      { type: 'CARD_CHOOSE', option: 0, cell: 12 },
    ];
    for (const a of intents) expect(ok(env(a)), JSON.stringify(a)).toBe(true);
  });

  it('rejects every system action, even with a valid envelope', () => {
    for (const type of SYSTEM_ACTION_TYPES) expect(ok(env({ type }))).toBe(false);
  });

  it('rejects randomness and room fields from the client (D108, D12)', () => {
    expect(ok(env({ type: 'ROLL', dice: [6, 6] }))).toBe(false);
    expect(
      ok(env({ type: 'CARD_CHOOSE', option: 0, spare: { dice: [1, 1, 1], deckOrder: [] } })),
    ).toBe(false);
    expect(ok(env({ type: 'END_TURN', seq: 5 }))).toBe(false);
    expect(ok(env({ type: 'END_TURN', by: 1 }))).toBe(false);
    expect(ok(env({ type: 'BUILD_BASKET', cells: [1], clientActionId: id }))).toBe(false);
    expect(ok(env({ type: 'END_TURN' }, { seq: 1 }))).toBe(false);
  });

  it('rejects floats, negatives and out-of-range values (AGENTS.md: integers only)', () => {
    expect(ok(env({ type: 'BID', amount: 1.5, expectedHigh: null }))).toBe(false);
    expect(ok(env({ type: 'BID', amount: -1, expectedHigh: null }))).toBe(false);
    expect(ok(env({ type: 'BID', amount: 2 ** 53, expectedHigh: null }))).toBe(false);
    expect(ok(env({ type: 'BID', amount: '250', expectedHigh: null }))).toBe(false);
    expect(ok(env({ type: 'BUILD', cell: BOARD_SIZE }))).toBe(false);
    expect(ok(env({ type: 'BUILD', cell: 0.5 }))).toBe(false);
    expect(ok(env({ type: 'TRADE_OFFER', to: 5, give: bundle, get: bundle }))).toBe(false);
    expect(ok(env({ type: 'TRADE_ACCEPT', offerId: 0, expectedVersion: 0 }))).toBe(false);
    expect(ok(env({ type: 'CARD_CHOOSE', option: 2 }))).toBe(false);
    expect(ok(env({ type: 'PICK_ROLE', role: 'banker' }))).toBe(false);
    expect(ok(env({ type: 'END_TURN' }, { seatId: 1.5 }))).toBe(false);
  });

  it('rejects duplicate or empty basket cells', () => {
    expect(ok(env({ type: 'BUILD_BASKET', cells: [1, 1] }))).toBe(false);
    expect(ok(env({ type: 'BUILD_BASKET', cells: [] }))).toBe(false);
    expect(
      ok(env({ type: 'TRADE_OFFER', to: 1, give: { ...bundle, cells: [3, 3] }, get: bundle })),
    ).toBe(false);
  });

  it('lets a 2-cell trade through to the engine (TRADE_LIMIT) but bounds the wire', () => {
    const offer = (cells: number[]): unknown =>
      env({ type: 'TRADE_OFFER', to: 1, give: { ...bundle, cells }, get: bundle });
    expect(ok(offer([1, 3]))).toBe(true);
    expect(ok(offer([1, 3, 4, 5]))).toBe(false);
  });

  it('needs a UUID client action id (D18)', () => {
    expect(ok({ seatId: 0, action: { type: 'ROLL' } })).toBe(false);
    expect(ok({ clientActionId: 'abc', seatId: 0, action: { type: 'ROLL' } })).toBe(false);
  });

  it('the largest client message fits in one frame (D83)', () => {
    const all = Array.from({ length: BOARD_SIZE }, (_, i) => i);
    const bigBundle = {
      cash: Number.MAX_SAFE_INTEGER,
      cells: all.slice(0, MAX_TRADE_CELLS_PER_SIDE),
      jailPass: 1,
    };
    const msgs = [
      env({ type: 'BUILD_BASKET', cells: all }),
      env({
        type: 'TRADE_COUNTER',
        offerId: Number.MAX_SAFE_INTEGER,
        expectedVersion: Number.MAX_SAFE_INTEGER,
        give: bigBundle,
        get: bigBundle,
      }),
    ];
    for (const m of msgs) {
      expect(ok(m)).toBe(true);
      const json = JSON.stringify(m);
      expect(json).toMatch(/^[\x20-\x7e]*$/);
      expect(json.length).toBeLessThanOrEqual(MAX_FRAME_BYTES);
    }
  });
});

describe('JoinOptions (ADR 0003 §6, ADR 0006)', () => {
  it('accepts first join and rejoin, rejects junk', () => {
    expect(JoinOptions.safeParse({ protocolVersion: 1, matchId: 'm1' }).success).toBe(true);
    expect(
      JoinOptions.safeParse({ protocolVersion: 1, matchId: 'm1', seatToken: 'x'.repeat(43) })
        .success,
    ).toBe(true);
    expect(JoinOptions.safeParse({ protocolVersion: 1.5, matchId: 'm1' }).success).toBe(false);
    expect(JoinOptions.safeParse({ protocolVersion: 1, matchId: '' }).success).toBe(false);
    expect(JoinOptions.safeParse({ protocolVersion: 1, matchId: 'm', admin: true }).success).toBe(
      false,
    );
  });
});
