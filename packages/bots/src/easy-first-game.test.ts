import { describe, expect, it } from 'vitest';
import type { Action, MatchState, ProjectedState, RoleId, SeatId } from '@rollisle/engine';
import { cheapestGroup } from './board.ts';
import { createEasyBot } from './easy.ts';
import { apply, inputFor, own, roll, started } from './helpers.test-util.ts';
import { runMatch } from './sim/match.ts';
import { createNewbieBot } from './sim/newbie.ts';
import { seededRng } from './sim/rng.ts';
import type { Table } from './types.ts';

const firstGame: Table = { humans: [1 as SeatId], newcomers: [1 as SeatId], firstGame: true };
const room: Table = { humans: [1 as SeatId], newcomers: [] };
/** Same table without the «Перша гра» flag: the D133 calibration of the easy bot. */
const newcomerOnly: Table = { humans: [1 as SeatId], newcomers: [1 as SeatId] };

/** Seat 0 stands on cell 3 (group A, nominal 70), free. */
function onCheapCell(): MatchState {
  return roll(started(), 0, 1, 2);
}

describe('easy bot in «Перша гра» (spec §25 З5)', () => {
  it('the cheapest group is A', () => {
    expect(cheapestGroup(started().config)).toBe('A');
  });

  it('does not buy a cell of the cheapest group; elsewhere it buys as before', () => {
    const s = onCheapCell();
    const decision = { kind: 'turn', phase: 'awaitBuy' } as const;
    expect(createEasyBot().decide(inputFor(s, 0, decision, (v) => v, firstGame)).type).toBe(
      'DECLINE_BUY',
    );
    expect(createEasyBot().decide(inputFor(s, 0, decision, (v) => v, room)).type).toBe('BUY');
    expect(createEasyBot().decide(inputFor(s, 0, decision, (v) => v, newcomerOnly)).type).toBe(
      'BUY',
    );
  });

  it('buys such a cell again once the newcomer is out of the match', () => {
    const s = onCheapCell();
    const decision = { kind: 'turn', phase: 'awaitBuy' } as const;
    const out = (v: ProjectedState): ProjectedState => ({
      ...v,
      seats: v.seats.map((p) => (p.seat === 1 ? { ...p, status: 'bankrupt' } : p)),
    });
    expect(createEasyBot().decide(inputFor(s, 0, decision, out, firstGame)).type).toBe('BUY');
  });

  it('passes the auction of such a cell', () => {
    const s = apply(onCheapCell(), { type: 'DECLINE_BUY', by: 0 } as Omit<Action, 'seq'>);
    const decision = { kind: 'auction' } as const;
    expect(createEasyBot().decide(inputFor(s, 0, decision, (v) => v, firstGame)).type).toBe(
      'AUCTION_PASS',
    );
    expect(createEasyBot().decide(inputFor(s, 0, decision, (v) => v, room)).type).toBe('BID');
  });

  it('takes none of its cells in a trade', () => {
    let s = own(onCheapCell(), 1, [1]);
    s = apply(s, { type: 'DECLINE_BUY', by: 0 } as Omit<Action, 'seq'>);
    s = apply(s, { type: 'AUCTION_PASS', by: 0 } as Omit<Action, 'seq'>);
    s = apply(s, { type: 'AUCTION_PASS', by: 1 } as Omit<Action, 'seq'>);
    s = apply(s, {
      type: 'TRADE_OFFER',
      by: 1,
      to: 0,
      give: { cash: 0, cells: [1], jailPass: 0 },
      get: { cash: 50, cells: [], jailPass: 0 },
    } as Omit<Action, 'seq'>);
    const offerId = Number(Object.keys(s.trades)[0]);
    const decision = { kind: 'tradeReply', offerId } as const;
    expect(createEasyBot().decide(inputFor(s, 0, decision, (v) => v, firstGame)).type).toBe(
      'TRADE_REJECT',
    );
    expect(createEasyBot().decide(inputFor(s, 0, decision, (v) => v, room)).type).toBe(
      'TRADE_ACCEPT',
    );
  });

  it('the newcomer stand-in builds in most first games and wins more often than D133', () => {
    const rng = seededRng(2212);
    const n = 200;
    let built = 0;
    let wins = 0;
    for (let m = 0; m < n; m++) {
      const seat = (m % 4) as SeatId;
      const bots = [0, 1, 2, 3].map((i) => (i === seat ? createNewbieBot() : createEasyBot()));
      const roles = [0, 1, 2, 3].map((i) => (i === seat ? ('builder' as RoleId) : null));
      const table: Table = { humans: [seat], newcomers: [seat], firstGame: true };
      const run = runMatch(
        { players: 4, limitMin: 20, bots, roles, table, tempo: 'firstGameRoom' },
        rng,
      );
      expect(run.botErrors).toEqual([]);
      expect(run.rejections).toEqual([]);
      if (
        run.journal.some((a) => (a.type === 'BUILD' || a.type === 'BUILD_BASKET') && a.by === seat)
      )
        built += 1;
      if (run.state.result?.ranking[0] === seat) wins += 1;
    }
    expect(built / n).toBeGreaterThan(0.85);
    expect(wins / n).toBeGreaterThan(0.55);
    expect(wins / n).toBeLessThan(0.85);
  }, 60_000);
});
