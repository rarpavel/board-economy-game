import { describe, expect, it } from 'vitest';
import type { Action, MatchState } from '@rollisle/engine';
import { apply, inputFor, own, roll, started } from './helpers.test-util.ts';
import { createMediumBot, MEDIUM_DEFAULTS, tradeIsProfitable } from './medium.ts';
import { createExploiterBot } from './sim/exploiter.ts';
import { runMatch } from './sim/match.ts';
import { seededRng } from './sim/rng.ts';
import { valueFor } from './tactics.ts';

// Board: A = cells 1, 3, 4 (70); B = 9, 10, 11 (110); infra = 5, 12, 21, 28 (180).

describe('valuation (group-aware, D4)', () => {
  it('values the second piece ×1.3, the completing piece ×2, a blocking piece ×1.6, infra by the set', () => {
    const s = started(3);
    const at = (st: MatchState, c: number): number =>
      valueFor(inputFor(st, 0, { kind: 'turn', phase: 'preRoll' }), 0, c);
    expect(at(s, 3)).toBe(70);
    expect(at(own(s, 0, [1]), 3)).toBe(91);
    expect(at(own(s, 0, [1, 4]), 3)).toBe(140);
    expect(at(own(s, 1, [1, 4]), 3)).toBe(112);
    expect(at(s, 5)).toBe(180);
    expect(at(own(s, 0, [12, 21]), 5)).toBe(270);
  });
});

describe('medium bot decisions', () => {
  it('draws the ±10% bid noise once per auction and never bids above 0.9 × value × 1.1', () => {
    let s = roll(started(3), 0, 1, 2);
    s = apply(s, { type: 'DECLINE_BUY', by: 0 } as Omit<Action, 'seq'>);
    for (let k = 0; k < 20; k++) {
      const bot = createMediumBot();
      let st = s;
      let last = 0;
      for (;;) {
        const i = bot.decide({
          ...inputFor(st, 1, { kind: 'auction' }),
          rng: seededRng(k * 31 + last),
        });
        if (i.type !== 'BID') break;
        last = i.amount;
        st = apply(st, { ...i, by: 1 } as Omit<Action, 'seq'>);
        // the other bidder raises by the minimum
        const r = Math.ceil(70 * 0.05);
        st = apply(st, { type: 'BID', by: 2, amount: i.amount + r, expectedHigh: i.amount } as Omit<
          Action,
          'seq'
        >);
      }
      expect(last).toBeLessThanOrEqual(Math.floor(70 * 0.9 * 1.1));
    }
  });

  it('offers 1.45× the value for the missing third of a group, once per turn', () => {
    const s = own(own(started(3), 0, [1, 3]), 2, [4]);
    const bot = createMediumBot();
    const d = { kind: 'turn', phase: 'preRoll' } as const;
    expect(bot.decide(inputFor(s, 0, d))).toEqual({
      type: 'TRADE_OFFER',
      to: 2,
      give: { cash: 102, cells: [], jailPass: 0 },
      get: { cash: 0, cells: [4], jailPass: 0 },
    });
    expect(bot.decide(inputFor(s, 0, d))).toEqual({ type: 'ROLL' });
  });

  it('sells a group piece only at 1.45× to the seat it completes, not in a duel, never from its own pair', () => {
    const offer = (st: MatchState, cash: number, cell: number): MatchState =>
      apply(st, {
        type: 'TRADE_OFFER',
        by: 1,
        to: 0,
        give: { cash, cells: [], jailPass: 0 },
        get: { cash: 0, cells: [cell], jailPass: 0 },
      } as Omit<Action, 'seq'>);
    const ok = (st: MatchState): boolean =>
      tradeIsProfitable(
        inputFor(st, 0, { kind: 'tradeReply', offerId: st.lastOfferId }),
        st.lastOfferId,
        MEDIUM_DEFAULTS,
      );
    const three = own(own(started(3), 0, [4]), 1, [1, 3]);
    expect(ok(offer(three, 101, 4))).toBe(false);
    expect(ok(offer(three, 102, 4))).toBe(true);
    expect(ok(offer(own(own(started(3), 0, [4]), 1, [1]), 102, 4))).toBe(false);
    expect(ok(offer(own(own(started(2), 0, [4]), 1, [1, 3]), 102, 4))).toBe(false);
    expect(ok(offer(own(own(started(3), 0, [4, 9, 10]), 1, [1, 3, 11]), 150, 9))).toBe(false);
  });
});

describe('medium bot matches', () => {
  it('plays 300 matches against itself without rejected or replaced actions', () => {
    for (let g = 0; g < 300; g++) {
      const players = 2 + (g % 4);
      const run = runMatch(
        {
          players,
          limitMin: [15, 20, 40, 60][g % 4] as number,
          bots: Array.from({ length: players }, () => createMediumBot()),
        },
        seededRng(5000 + g),
      );
      expect(run.rejections).toEqual([]);
      expect(run.botErrors).toEqual([]);
      expect(run.state.status).toBe('finished');
    }
  }, 300_000);

  it('benchmark: wins at least 40% of duels against the exploiter (spec §12)', () => {
    const N = 300;
    let wins = 0;
    for (let g = 0; g < N; g++) {
      const ex = g % 2;
      const bots = [0, 1].map((i) => (i === ex ? createExploiterBot() : createMediumBot()));
      const run = runMatch({ players: 2, limitMin: 40, bots }, seededRng(77 + g));
      expect(run.botErrors).toEqual([]);
      if (run.state.result?.ranking[0] !== ex) wins += 1;
    }
    expect(wins / N).toBeGreaterThanOrEqual(0.4);
  }, 300_000);
});
