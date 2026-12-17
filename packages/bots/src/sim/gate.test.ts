import { describe, expect, it } from 'vitest';
import type { Action } from '@rollisle/engine';
import { createMediumBot } from '../medium.ts';
import { apply, inputFor, own, started } from '../helpers.test-util.ts';
import { formatGateReport, GATE_CELLS, playCell } from './gate.ts';
import { runMatch } from './match.ts';
import { createNewbieBot, NEWBIE_DEFAULTS, POST_FIRST_GAME } from './newbie.ts';
import { seededRng } from './rng.ts';

describe('#98 «player after the first game» stand-in', () => {
  it('follows the hints more often and accepts a trade from 1.1×', () => {
    expect(POST_FIRST_GAME).toEqual({
      ...NEWBIE_DEFAULTS,
      offerPct: 80,
      buildPct: 85,
      acceptTradeBp: 11000,
    });
  });

  it('takes 1.14× of the nominal for a cell; the newcomer wants 1.2×', () => {
    // Cell 1 has nominal 70; seat 1 offers 80 for it.
    const s = apply(own(started(3), 0, [1]), {
      type: 'TRADE_OFFER',
      by: 1,
      to: 0,
      give: { cash: 80, cells: [], jailPass: 0 },
      get: { cash: 0, cells: [1], jailPass: 0 },
    } as Omit<Action, 'seq'>);
    const input = inputFor(s, 0, { kind: 'tradeReply', offerId: s.lastOfferId });
    expect(createNewbieBot(POST_FIRST_GAME).decide(input).type).toBe('TRADE_ACCEPT');
    expect(createNewbieBot().decide(input).type).toBe('TRADE_REJECT');
  });
});

describe('#98 tempo firstGameRoom (room «Перша гра» preset, «Без таймерів» clock, D224)', () => {
  const bots = () => [createMediumBot(), createMediumBot(), createMediumBot()];

  it('no turn timer or emergency, bots 2 s per decision by default', () => {
    const run = runMatch(
      { players: 3, limitMin: 20, bots: bots(), tempo: 'firstGameRoom' },
      seededRng(9),
    );
    const two = runMatch(
      { players: 3, limitMin: 20, bots: bots(), tempo: 'firstGameRoom', decisionSec: 2 },
      seededRng(9),
    );
    expect(run.rejections).toEqual([]);
    expect(run.seats.every((s) => s.defaultTurns === 0 && s.zapasLeftSec === Infinity)).toBe(true);
    expect(run.clockSec).toBe(two.clockSec);
    expect(run.journal).toEqual(two.journal);
  });

  it('a slow person does not move the clock more than 12 s a turn, unlike firstGame (real time)', () => {
    const slow = { players: 3, limitMin: 20, thinkSec: [60, 2, 2] } as const;
    const room = runMatch({ ...slow, bots: bots(), tempo: 'firstGameRoom' }, seededRng(3));
    const real = runMatch({ ...slow, bots: bots(), tempo: 'firstGame' }, seededRng(3));
    expect(room.seats.every((s) => s.defaultTurns === 0)).toBe(true);
    expect(room.journal.some((a) => a.type === 'SYS_EMERGENCY_TIME')).toBe(false);
    expect(room.clockSec).toBeLessThan(room.realSec);
    expect(real.clockSec).toBe(real.realSec);
    // Less of the limit goes to the slow seat, so the room preset plays more rounds.
    expect(room.state.round).toBeGreaterThan(real.state.round);
  });
});

describe('#98 gate', () => {
  it('has the cells of the spec with their targets', () => {
    expect(GATE_CELLS.map((c) => [c.id, c.band])).toEqual([
      ['E1', [35, 45]],
      ['I1', [25, 30]],
      ['I2', null],
      ['M1', [40, 100]],
    ]);
  });

  it('plays a cell and reports share, interval and verdict', () => {
    const cell = GATE_CELLS.find((c) => c.id === 'I2');
    if (cell === undefined) throw new Error('no I2');
    const r = playCell(cell, 4, seededRng(11));
    expect(r.n).toBe(4);
    expect(r.share).toBe((100 * r.wins) / 4);
    expect(r.low).toBeLessThanOrEqual(r.share);
    expect(r.high).toBeGreaterThanOrEqual(r.share);
    expect(r.pass).toBeNull();
    const text = formatGateReport([r], '2026-12-17');
    expect(text).toContain('| I2 |');
    expect(text).toContain('```json');
  }, 60_000);
});
