import { describe, expect, it } from 'vitest';
import type { Action, MatchState } from '@rollisle/engine';
import { apply, inputFor, own, roll, started } from './helpers.test-util.ts';
import { createMediumBot, MEDIUM_DEFAULTS, tradeIsProfitable } from './medium.ts';
import { seededRng } from './sim/rng.ts';

// Board: A = cells 1, 3, 4 (70); B = 9, 10, 11 (110); infra = 5, 12, 21, 28 (180).

describe('medium bot spec guards', () => {
  const sell = (
    st: MatchState,
    give: { cash: number; cells: number[] },
    cell: number,
    extra = 0,
  ): boolean => {
    const s2 = apply(st, {
      type: 'TRADE_OFFER',
      by: 1,
      to: 0,
      give: { ...give, jailPass: 0 },
      get: { cash: extra, cells: [cell], jailPass: 0 },
    } as Omit<Action, 'seq'>);
    return tradeIsProfitable(
      inputFor(s2, 0, { kind: 'tradeReply', offerId: s2.lastOfferId }),
      s2.lastOfferId,
      MEDIUM_DEFAULTS,
    );
  };

  it('D242: sells infrastructure only to a seat without any', () => {
    expect(sell(own(started(3), 0, [5]), { cash: 261, cells: [] }, 5)).toBe(true);
    expect(sell(own(own(started(3), 0, [5]), 1, [12]), { cash: 261, cells: [] }, 5)).toBe(false);
  });

  it('D96: in a duel a group piece goes only for another object', () => {
    const duel = own(own(started(2), 0, [4, 11]), 1, [1, 3, 9]);
    expect(sell(duel, { cash: 102, cells: [] }, 4)).toBe(false);
    // object for object (+10 from us for the 67% rule): B 9 is our second piece of B (×1.3 = 143) against
    // 1.45 × 70 + 10 = 112 for A 4
    expect(sell(duel, { cash: 0, cells: [9] }, 4, 10)).toBe(true);
  });

  it('draws the bid noise once per auction, and the ceiling varies between auctions', () => {
    let s = roll(started(3), 0, 1, 2);
    s = apply(s, { type: 'DECLINE_BUY', by: 0 } as Omit<Action, 'seq'>);
    const lastBid = (seed: number): number => {
      const bot = createMediumBot();
      let st = s;
      let last = 0;
      for (let k = 0; k < 50; k++) {
        const i = bot.decide({
          ...inputFor(st, 1, { kind: 'auction' }),
          rng: seededRng(seed * 1000 + k),
        });
        if (i.type !== 'BID') break;
        last = i.amount;
        st = apply(st, { ...i, by: 1 } as Omit<Action, 'seq'>);
        st = apply(st, { type: 'BID', by: 2, amount: i.amount + 4, expectedHigh: i.amount } as Omit<
          Action,
          'seq'
        >);
      }
      return last;
    };
    const caps = new Set(Array.from({ length: 30 }, (_, k) => lastBid(k)));
    expect(caps.size).toBeGreaterThan(1);
  });
});
