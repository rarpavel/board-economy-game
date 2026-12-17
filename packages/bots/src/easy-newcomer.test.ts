import { describe, expect, it } from 'vitest';
import type { Action, MatchState, RoleId, SeatId } from '@rollisle/engine';
import { createEasyBot } from './easy.ts';
import { apply, inputFor, roll, started } from './helpers.test-util.ts';
import { runMatch } from './sim/match.ts';
import { createNewbieBot } from './sim/newbie.ts';
import { seededRng } from './sim/rng.ts';
import type { Rng } from './types.ts';

/** Seat 1 offers 100 (≈1.43×) for seat 0's cell 3 (nominal 70). */
function offered(): MatchState {
  let s = roll(started(), 0, 1, 2);
  s = apply(s, { type: 'BUY', by: 0 } as Omit<Action, 'seq'>);
  return apply(s, {
    type: 'TRADE_OFFER',
    by: 1,
    to: 0,
    give: { cash: 100, cells: [], jailPass: 0 },
    get: { cash: 0, cells: [3], jailPass: 0 },
  } as Omit<Action, 'seq'>);
}

const newcomer = { humans: [1 as SeatId], newcomers: [1 as SeatId] };

function reply(bot: ReturnType<typeof createEasyBot>, s: MatchState, rng?: Rng): string {
  const id = Number(Object.keys(s.trades)[0]);
  const input = inputFor(s, 0, { kind: 'tradeReply', offerId: id }, (v) => v, newcomer);
  return bot.decide(rng === undefined ? input : { ...input, rng }).type;
}

describe('easy bot and a newcomer (D133)', () => {
  it('sells a cell to a newcomer only with the configured chance; other bots are not affected', () => {
    const s = offered();
    expect(reply(createEasyBot({ newcomerSalePct: 0 }), s)).toBe('TRADE_REJECT');
    expect(reply(createEasyBot({ newcomerSalePct: 100 }), s)).toBe('TRADE_ACCEPT');
    const id = Number(Object.keys(s.trades)[0]);
    const fromBot = inputFor(s, 0, { kind: 'tradeReply', offerId: id });
    expect(createEasyBot({ newcomerSalePct: 0 }).decide(fromBot).type).toBe('TRADE_ACCEPT');
  });

  it('decides once per cell: asking again does not change the answer', () => {
    const s = offered();
    for (let k = 0; k < 20; k++) {
      const bot = createEasyBot();
      const rng = seededRng(100 + k);
      const first = reply(bot, s, rng);
      for (let j = 0; j < 5; j++) expect(reply(bot, s, rng)).toBe(first);
    }
  });

  it('«Перша гра»: the newcomer stand-in wins 30–50% against three easy bots', () => {
    const rng = seededRng(2026);
    const n = 200;
    let wins = 0;
    for (let m = 0; m < n; m++) {
      const seat = (m % 4) as SeatId;
      const bots = [0, 1, 2, 3].map((i) => (i === seat ? createNewbieBot() : createEasyBot()));
      const roles = [0, 1, 2, 3].map((i) => (i === seat ? ('builder' as RoleId) : null));
      const table = { humans: [seat], newcomers: [seat] };
      const run = runMatch(
        { players: 4, limitMin: 20, bots, roles, table, tempo: 'firstGame' },
        rng,
      );
      expect(run.botErrors).toEqual([]);
      if (run.state.result?.ranking[0] === seat) wins += 1;
    }
    expect(wins / n).toBeGreaterThan(0.3);
    expect(wins / n).toBeLessThan(0.5);
  }, 60_000);
});
