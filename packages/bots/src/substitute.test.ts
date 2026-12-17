import { describe, expect, it } from 'vitest';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import { apply, inputFor, roll, started, withCash } from './helpers.test-util.ts';
import { createSubstituteBot } from './substitute.ts';
import type { BotInput, ClientIntent, Decision } from './types.ts';

const full = createSubstituteBot({ restricted: false });
const restricted = createSubstituteBot({ restricted: true });

/** An input whose basic options are given (debt and card choices need long engine setups; the bot reads only these). */
function withLegal(
  s: MatchState,
  seat: SeatId,
  decision: Decision,
  legal: ClientIntent[],
): BotInput {
  return { ...inputFor(s, seat, { kind: 'turn', phase: 'preRoll' }), decision, legal };
}

function declined(): MatchState {
  const s = roll(started(), 0, 1, 2); // seat 0 on property 3, nominal 70
  return apply(s, { type: 'DECLINE_BUY', by: 0 } as Omit<Action, 'seq'>);
}

describe('substitute bot (#67, D97, D163)', () => {
  it('buys a free property at nominal only when the cash covers it', () => {
    const s = roll(started(), 0, 1, 2);
    const d = { kind: 'turn', phase: 'awaitBuy' } as const;
    expect(full.plan(inputFor(s, 0, d, (v) => withCash(v, 0, 70)))).toEqual({
      kind: 'act',
      intent: { type: 'BUY' },
    });
    expect(full.plan(inputFor(s, 0, d, (v) => withCash(v, 0, 69)))).toEqual({
      kind: 'act',
      intent: { type: 'DECLINE_BUY' },
    });
  });

  it('restricted: never buys, the property goes to the auction', () => {
    const s = roll(started(), 0, 1, 2);
    expect(restricted.plan(inputFor(s, 0, { kind: 'turn', phase: 'awaitBuy' }))).toEqual({
      kind: 'act',
      intent: { type: 'DECLINE_BUY' },
    });
  });

  it('bids up to exactly the nominal and never above it', () => {
    let s = declined();
    const d = { kind: 'auction' } as const;
    expect(full.plan(inputFor(s, 1, d))).toEqual({
      kind: 'act',
      intent: { type: 'BID', amount: 35, expectedHigh: null },
    });
    s = apply(s, { type: 'BID', by: 0, amount: 66, expectedHigh: null } as Omit<Action, 'seq'>);
    // next raise 70 = nominal: bids
    expect(full.plan(inputFor(s, 1, d))).toEqual({
      kind: 'act',
      intent: { type: 'BID', amount: 70, expectedHigh: 66 },
    });
    s = apply(s, { type: 'BID', by: 1, amount: 70, expectedHigh: 66 } as Omit<Action, 'seq'>);
    // the next raise (74) is above the nominal 70: passes
    expect(full.plan(inputFor(s, 0, d))).toEqual({ kind: 'act', intent: { type: 'AUCTION_PASS' } });
  });

  it('does not bid more than its cash', () => {
    const s = declined();
    expect(full.plan(inputFor(s, 1, { kind: 'auction' }, (v) => withCash(v, 1, 34)))).toEqual({
      kind: 'act',
      intent: { type: 'AUCTION_PASS' },
    });
  });

  it('restricted: passes every auction', () => {
    expect(restricted.plan(inputFor(declined(), 1, { kind: 'auction' }))).toEqual({
      kind: 'act',
      intent: { type: 'AUCTION_PASS' },
    });
  });

  it('rolls before the roll and ends the turn after it, managing nothing', () => {
    const s = started();
    for (const bot of [full, restricted]) {
      expect(bot.plan(inputFor(s, 0, { kind: 'turn', phase: 'preRoll' }))).toEqual({
        kind: 'act',
        intent: { type: 'ROLL' },
      });
    }
    let t = roll(s, 0, 1, 2);
    t = apply(t, { type: 'BUY', by: 0 } as Omit<Action, 'seq'>);
    expect(full.plan(inputFor(t, 0, { kind: 'turn', phase: 'postRoll' }))).toEqual({
      kind: 'act',
      intent: { type: 'END_TURN' },
    });
  });

  it('in jail rolls for a double instead of paying or using a pass', () => {
    const s = started();
    const input = withLegal(s, 0, { kind: 'turn', phase: 'preRoll' }, [
      { type: 'ROLL' },
      { type: 'JAIL_USE_PASS' },
      { type: 'JAIL_PAY' },
    ]);
    expect(full.plan(input)).toEqual({ kind: 'act', intent: { type: 'ROLL' } });
  });

  it('pays a debt the cash covers; otherwise the room default (full) or waiting (restricted)', () => {
    const s = started();
    const d = { kind: 'debt' } as const;
    const canPay = withLegal(s, 0, d, [{ type: 'DEBT_PAY' }, { type: 'MORTGAGE', cell: 3 }]);
    const cannot = withLegal(s, 0, d, [
      { type: 'DECLARE_BANKRUPTCY' },
      { type: 'MORTGAGE', cell: 3 },
    ]);
    expect(full.plan(canPay)).toEqual({ kind: 'act', intent: { type: 'DEBT_PAY' } });
    expect(restricted.plan(canPay)).toEqual({ kind: 'act', intent: { type: 'DEBT_PAY' } });
    expect(full.plan(cannot)).toEqual({ kind: 'timeout' });
    expect(restricted.plan(cannot)).toEqual({ kind: 'wait' });
  });

  it('takes the card timeout option (listed first by legalOptions)', () => {
    const d = { kind: 'cardChoice' } as const;
    const input = withLegal(started(), 0, d, [
      { type: 'CARD_CHOOSE', option: 1 },
      { type: 'CARD_CHOOSE', option: 0 },
    ]);
    expect(full.plan(input)).toEqual({ kind: 'act', intent: { type: 'CARD_CHOOSE', option: 1 } });
  });

  it('never answers a trade offer, so it runs out by TTL', () => {
    let s = roll(started(), 0, 1, 2);
    s = apply(s, { type: 'BUY', by: 0 } as Omit<Action, 'seq'>);
    s = apply(s, {
      type: 'TRADE_OFFER',
      by: 1,
      to: 0,
      give: { cash: 100, cells: [], jailPass: 0 },
      get: { cash: 0, cells: [3], jailPass: 0 },
    } as Omit<Action, 'seq'>);
    const offerId = Number(Object.keys(s.trades)[0]);
    for (const bot of [full, restricted])
      expect(bot.plan(inputFor(s, 0, { kind: 'tradeReply', offerId }))).toEqual({ kind: 'wait' });
  });

  it('picks one of its two offered roles', () => {
    const roles: ClientIntent[] = [
      { type: 'PICK_ROLE', role: 'builder' },
      { type: 'PICK_ROLE', role: 'auctioneer' },
    ];
    const m = full.plan(withLegal(started(), 0, { kind: 'rolePick' }, roles));
    expect(m.kind).toBe('act');
    expect(roles).toContainEqual(m.kind === 'act' ? m.intent : null);
  });

  it('never returns trade, build, mortgage or redeem intents over random play', () => {
    const banned = new Set([
      'TRADE_OFFER',
      'TRADE_ACCEPT',
      'TRADE_COUNTER',
      'BUILD',
      'BUILD_BASKET',
      'SELL_UPGRADE',
      'MORTGAGE',
      'REDEEM',
    ]);
    const s = started();
    const inputs: BotInput[] = [
      inputFor(s, 0, { kind: 'turn', phase: 'preRoll' }),
      inputFor(roll(s, 0, 1, 2), 0, { kind: 'turn', phase: 'awaitBuy' }),
      inputFor(declined(), 1, { kind: 'auction' }),
      withLegal(s, 0, { kind: 'debt' }, [
        { type: 'MORTGAGE', cell: 3 },
        { type: 'SELL_UPGRADE', cell: 3 },
      ]),
    ];
    for (const bot of [full, restricted])
      for (const i of inputs) {
        const m = bot.plan(i);
        if (m.kind === 'act') expect(banned.has(m.intent.type)).toBe(false);
      }
  });
});
