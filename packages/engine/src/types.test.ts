import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  isBalance,
  isMoney,
  PLAYER_ACTION_TYPES,
  reduce,
  REJECT_CODES,
  SYSTEM_ACTION_TYPES,
  type Action,
  type MatchState,
  type PlayerAction,
  type RejectCode,
  type SystemAction,
} from './index.ts';

// engine-draft v9 §3.1, copied verbatim (D261 adds BID_ABOVE_CAP, TRADE_LAST_ROUND, TRADE_REVERSE_BLOCKED).
type DraftRejectCode =
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'BLOCKED_BY_INTERRUPT'
  | 'INSUFFICIENT_CASH'
  | 'NOT_OWNER'
  | 'GROUP_INCOMPLETE'
  | 'GROUP_HAS_MORTGAGE'
  | 'MAX_LEVEL'
  | 'LEVEL_COOLDOWN'
  | 'HAS_UPGRADES'
  | 'NOT_MORTGAGED'
  | 'ALREADY_MORTGAGED'
  | 'BID_TOO_LOW'
  | 'STALE_HIGH'
  | 'ALREADY_HIGH_BIDDER'
  | 'PASSED'
  | 'NOT_ELIGIBLE'
  | 'BID_ABOVE_CAP'
  | 'TRADE_LAST_ROUND'
  | 'TRADE_REVERSE_BLOCKED'
  | 'TRADE_LIMIT'
  | 'TRADE_COOLDOWN'
  | 'TRADE_STALE'
  | 'TRADE_UNFAIR'
  | 'TRADE_ITEM_UNAVAILABLE'
  | 'TRADE_GROUP_UPGRADED'
  | 'JAIL_PASS_LIMIT'
  | 'DEBT_NOT_COVERED'
  | 'BANKRUPTCY_NOT_ALLOWED'
  | 'DEBT_ACTION_NOT_ALLOWED'
  | 'DEBTOR_CASH_DECREASE'
  | 'CASH_RESERVE_10PCT'
  | 'OFFER_CHANGED'
  | 'CHOICE_DISABLED'
  | 'ROLE_TAKEN'
  | 'ROLE_NOT_OFFERED'
  | 'MATCH_FINISHED';

describe('engine types (engine-draft v9 §1–3)', () => {
  it('RejectCode equals §3.1', () => {
    expectTypeOf<RejectCode>().toEqualTypeOf<DraftRejectCode>();
    expect(new Set(REJECT_CODES).size).toBe(REJECT_CODES.length);
    expect(REJECT_CODES).toHaveLength(37);
  });

  it('action type lists cover the whole Action union', () => {
    expectTypeOf<(typeof PLAYER_ACTION_TYPES)[number]>().toEqualTypeOf<PlayerAction['type']>();
    expectTypeOf<(typeof SYSTEM_ACTION_TYPES)[number]>().toEqualTypeOf<SystemAction['type']>();
    expect(PLAYER_ACTION_TYPES).toHaveLength(23);
    expect(SYSTEM_ACTION_TYPES).toHaveLength(12);
  });

  it('glued actions carry their randomness (D108, D230, D259)', () => {
    const spare = { dice: [3, 4, 5], deckOrder: ['1', '2'] } as const;
    const roll: Action = { seq: 7, by: 0, type: 'ROLL', dice: [2, 2], spare };
    const timeout: Action = {
      seq: 8,
      by: 'system',
      type: 'SYS_TIMEOUT',
      scope: 'turnStep',
      turnId: 3,
      dice: [1, 6],
      spare,
    };
    const resolve: Action = {
      seq: 3,
      by: 'system',
      type: 'SYS_ROLE_RESOLVE',
      randomPicks: { 1: 'logist' },
      freeOrder: ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'],
    };
    expect([roll.type, timeout.type, resolve.type]).toEqual([
      'ROLL',
      'SYS_TIMEOUT',
      'SYS_ROLE_RESOLVE',
    ]);
    // @ts-expect-error a player action cannot come from 'system'
    const bad: Action = { seq: 1, by: 'system', type: 'END_TURN' };
    expect(bad.type).toBe('END_TURN');
  });

  it('Money is an integer', () => {
    expect(isMoney(1800)).toBe(true);
    expect(isMoney(-40)).toBe(true);
    expect(isMoney(0.5)).toBe(false);
    expect(isMoney(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
    expect(isMoney('10')).toBe(false);
    expect(isBalance(0)).toBe(true);
    expect(isBalance(-1)).toBe(false);
  });

  it('reducer stub rejects with WRONG_PHASE and keeps the state', () => {
    const state = {} as MatchState;
    const result = reduce(state, { seq: 1, by: 'system', type: 'SYS_AUCTION_CLOSE' });
    expect(result).toEqual({ ok: false, error: 'WRONG_PHASE' });
  });
});
