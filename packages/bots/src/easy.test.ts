import { describe, expect, it } from 'vitest';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import { createEasyBot, EASY_DEFAULTS, easyAccepts } from './easy.ts';
import { apply, inputFor, roll, started, withCash } from './helpers.test-util.ts';
import { runMatch } from './sim/match.ts';
import { seededRng } from './sim/rng.ts';

const easy = createEasyBot();

describe('easy bot decisions', () => {
  it('buys when 250 stays after the purchase, declines otherwise', () => {
    const s = roll(started(), 0, 1, 2); // property A, 70
    const d = { kind: 'turn', phase: 'awaitBuy' } as const;
    expect(easy.decide(inputFor(s, 0, d))).toEqual({ type: 'BUY' });
    expect(easy.decide(inputFor(s, 0, d, (v) => withCash(v, 0, 319)))).toEqual({
      type: 'DECLINE_BUY',
    });
    expect(easy.decide(inputFor(s, 0, d, (v) => withCash(v, 0, 320)))).toEqual({ type: 'BUY' });
  });

  it('bids the minimum up to the nominal while keeping 250', () => {
    let s = roll(started(), 0, 1, 2);
    s = apply(s, { type: 'DECLINE_BUY', by: 0 } as Omit<Action, 'seq'>);
    const d = { kind: 'auction' } as const;
    expect(easy.decide(inputFor(s, 1, d))).toEqual({ type: 'BID', amount: 35, expectedHigh: null });
    expect(easy.decide(inputFor(s, 1, d, (v) => withCash(v, 1, 284)))).toEqual({
      type: 'AUCTION_PASS',
    });
    s = apply(s, { type: 'BID', by: 1, amount: 70, expectedHigh: null } as Omit<Action, 'seq'>);
    // the next raise (74) is above the nominal 70
    expect(easy.decide(inputFor(s, 0, d))).toEqual({ type: 'AUCTION_PASS' });
  });

  it('accepts a trade only from 1.2× the nominal it gives', () => {
    let s = roll(started(), 0, 1, 2);
    s = apply(s, { type: 'BUY', by: 0 } as Omit<Action, 'seq'>); // seat 0 owns cell 3 (70)
    const offer = (cash: number): MatchState =>
      apply(s, {
        type: 'TRADE_OFFER',
        by: 1,
        to: 0,
        give: { cash, cells: [], jailPass: 0 },
        get: { cash: 0, cells: [3], jailPass: 0 },
      } as Omit<Action, 'seq'>);
    const reply = (st: MatchState): string => {
      const id = Number(Object.keys(st.trades)[0]);
      return easy.decide(inputFor(st, 0, { kind: 'tradeReply', offerId: id })).type;
    };
    expect(reply(offer(83))).toBe('TRADE_REJECT');
    expect(reply(offer(84))).toBe('TRADE_ACCEPT');
  });

  it('rounds the 1.2× threshold up (giving 71 worth needs 85.2)', () => {
    let s = roll(started(), 0, 1, 2);
    s = apply(s, { type: 'BUY', by: 0 } as Omit<Action, 'seq'>);
    const terms = {
      from: 1 as SeatId,
      to: 0 as SeatId,
      give: { cash: 85, cells: [], jailPass: 0 as const },
      get: { cash: 1, cells: [3], jailPass: 0 as const },
    };
    // D269 (spec §25 З8): the engine refuses cash on both sides, so the rule is checked on the bot's price alone.
    expect(() => apply(s, { type: 'TRADE_OFFER', by: 1, ...terms } as Omit<Action, 'seq'>)).toThrow(
      'TRADE_UNFAIR',
    );
    const input = inputFor(s, 0, { kind: 'turn', phase: 'preRoll' });
    const offer = { ...terms, id: 1, version: 1 } as unknown as Parameters<typeof easyAccepts>[1];
    expect(easyAccepts(input, offer, EASY_DEFAULTS)).toBe(false);
    expect(easyAccepts(input, { ...offer, give: { ...terms.give, cash: 86 } }, EASY_DEFAULTS)).toBe(
      true,
    );
  });
});

describe('easy bot matches', () => {
  // Spec §25 З195 (D455): it builds up to the first level and offers bots the last piece of a group; before, none.
  it('plays 1000 matches against itself without rejected or replaced actions, builds no further than the first level', () => {
    const counts = { matches: 0, builds: 0, offers: 0, timeEnd: 0 };
    for (let g = 0; g < 1000; g++) {
      const players = 2 + (g % 4);
      const limitMin = [15, 20, 40, 60][g % 4] as number;
      const run = runMatch(
        { players, limitMin, bots: Array.from({ length: players }, () => createEasyBot()) },
        seededRng(1000 + g),
      );
      expect(run.rejections).toEqual([]);
      expect(run.botErrors).toEqual([]);
      expect(run.state.status).toBe('finished');
      counts.matches += 1;
      if (run.state.result?.reason === 'time') counts.timeEnd += 1;
      for (const a of run.journal) {
        if (a.by === 'system') continue;
        if (a.type === 'BUILD' || a.type === 'BUILD_BASKET') counts.builds += 1;
        if (a.type === 'TRADE_OFFER' || a.type === 'TRADE_COUNTER') counts.offers += 1;
      }
      expect(run.state.cells.every((c) => c.level <= 1)).toBe(true);
    }
    expect(counts.matches).toBe(1000);
    expect(counts.builds).toBeGreaterThan(0);
    expect(counts.offers).toBeGreaterThan(0);
  }, 300_000);

  it('keeps the 250 reserve after every purchase unless the cell completes its group', () => {
    let buys = 0;
    for (let g = 0; g < 100; g++) {
      const run = runMatch(
        { players: 4, limitMin: 20, bots: Array.from({ length: 4 }, () => createEasyBot()) },
        seededRng(g),
      );
      let s: MatchState | null = null;
      for (const a of run.journal) {
        const before: MatchState | null = s;
        s = apply(s, a);
        if (a.type !== 'BUY' || before === null) continue;
        buys += 1;
        const by = a.by as SeatId;
        const c = before.seats[by]?.position as number;
        const def = s.config.board[c];
        const completes =
          def?.kind === 'property' &&
          s.config.board.every(
            (d, i) => d.kind !== 'property' || d.group !== def.group || s?.cells[i]?.owner === by,
          );
        if (!completes) expect(s.seats[by]?.cash).toBeGreaterThanOrEqual(250);
      }
    }
    expect(buys).toBeGreaterThan(1000);
  }, 120_000);
});
