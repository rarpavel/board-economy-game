import { describe, expect, it } from 'vitest';
import type { Action } from '@rollisle/engine';
import { apply, inputFor, own, roll, started, withCash } from './helpers.test-util.ts';
import { createIntermediateBot, INTERMEDIATE_DEFAULTS } from './intermediate.ts';
import { createMediumBot } from './medium.ts';
import { runMatch } from './sim/match.ts';
import { seededRng } from './sim/rng.ts';

describe('intermediate bot', () => {
  it('exposes its parameters for calibration', () => {
    expect(INTERMEDIATE_DEFAULTS).toMatchObject({
      buyReserve: 200,
      bidReserve: 200,
      capAtNominal: true,
      offersToHumans: false,
    });
    expect(createIntermediateBot().level).toBe('intermediate');
  });

  it('never offers a trade to a human first, but does to a bot', () => {
    const s = own(own(started(3), 0, [1, 3]), 2, [4]);
    const d = { kind: 'turn', phase: 'preRoll' } as const;
    const human = { humans: [2 as const], newcomers: [] };
    expect(createIntermediateBot().decide(inputFor(s, 0, d, (v) => v, human))).toEqual({
      type: 'ROLL',
    });
    expect(createIntermediateBot().decide(inputFor(s, 0, d)).type).toBe('TRADE_OFFER');
    expect(createMediumBot().decide(inputFor(s, 0, d, (v) => v, human)).type).toBe('TRADE_OFFER');
  });

  it('keeps 200 after a purchase', () => {
    const s = roll(started(), 0, 1, 2); // property A, 70
    const d = { kind: 'turn', phase: 'awaitBuy' } as const;
    expect(createIntermediateBot().decide(inputFor(s, 0, d, (v) => withCash(v, 0, 269))).type).toBe(
      'DECLINE_BUY',
    );
    expect(createIntermediateBot().decide(inputFor(s, 0, d, (v) => withCash(v, 0, 270))).type).toBe(
      'BUY',
    );
  });

  it('never bids above the nominal, even for the piece that completes its group', () => {
    let s = own(roll(started(3), 0, 1, 2), 1, [1, 4]); // seat 1 holds A 1 and 4; cell 3 is up for auction
    s = apply(s, { type: 'DECLINE_BUY', by: 0 } as Omit<Action, 'seq'>);
    const bot = createIntermediateBot();
    let last = 0;
    for (;;) {
      const i = bot.decide(inputFor(s, 1, { kind: 'auction' }));
      if (i.type !== 'BID') break;
      last = i.amount;
      s = apply(s, { ...i, by: 1 } as Omit<Action, 'seq'>);
      s = apply(s, { type: 'BID', by: 2, amount: i.amount + 4, expectedHigh: i.amount } as Omit<
        Action,
        'seq'
      >);
    }
    expect(last).toBeGreaterThan(0);
    expect(last).toBeLessThanOrEqual(70);
  });

  it('plays 300 matches against itself without rejected or replaced actions', () => {
    for (let g = 0; g < 300; g++) {
      const players = 2 + (g % 4);
      const run = runMatch(
        {
          players,
          limitMin: [15, 20, 40, 60][g % 4] as number,
          bots: Array.from({ length: players }, () => createIntermediateBot()),
        },
        seededRng(9000 + g),
      );
      expect(run.rejections).toEqual([]);
      expect(run.botErrors).toEqual([]);
      expect(run.state.status).toBe('finished');
    }
  }, 300_000);
});
