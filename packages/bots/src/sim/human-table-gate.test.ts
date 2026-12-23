import { describe, expect, it } from 'vitest';
import type { Action } from '@rollisle/engine';
import { apply, inputFor, own, started } from '../helpers.test-util.ts';
import { formatGateReport, HUMAN_TABLE_CELLS, playCell } from './gate.ts';
import { seededRng } from './rng.ts';
import { createSwapfitBot } from './swapfit.ts';

describe('#98 gate at tables with a person (spec §25 З100)', () => {
  it('has the no-building, short and three-player, and swapfit cells with their targets', () => {
    expect(HUMAN_TABLE_CELLS.map((c) => [c.id, c.measure, c.band])).toEqual([
      ['B3', 'noBuild', [0, 10]],
      ['B4', 'noBuild', [0, 10]],
      ['B5', 'noBuild', [0, 10]],
      ['I3', 'focus', null],
      ['I4', 'focus', null],
      ['X2', 'focus', [0, 57]],
      ['X4', 'focus', [0, 32]],
    ]);
    expect(HUMAN_TABLE_CELLS.every((c) => c.bots === 'intermediate' && c.people)).toBe(true);
  });

  it('counts matches in which nobody built a level', () => {
    const cell = HUMAN_TABLE_CELLS.find((c) => c.id === 'B3');
    if (cell === undefined) throw new Error('no B3');
    const r = playCell(cell, 3, seededRng(5));
    expect(r.n).toBe(3);
    expect(r.wins).toBeGreaterThanOrEqual(0);
    expect(r.wins).toBeLessThanOrEqual(3);
    expect(formatGateReport([r], '2026-12-23')).toContain('| B3 |');
    expect(formatGateReport([r], '2026-12-23')).toContain('no level built');
  }, 60_000);
});

describe('«swapfit» stand-in', () => {
  it('asks for the third piece with its cheapest spare cell worth 67% of 1.45× plus cash', () => {
    // Seat 0 holds B 10, B 11, A 1 (70) and C 13 (150); the bot at seat 1 holds B 9 (1.45 × 110 = 160).
    const s = own(own(started(3), 0, [10, 11, 1, 13]), 1, [9]);
    const input = inputFor(s, 0, { kind: 'turn', phase: 'preRoll' } as const);
    const offer = createSwapfitBot().decide(input);
    expect(offer.type).toBe('TRADE_OFFER');
    if (offer.type !== 'TRADE_OFFER') return;
    expect(offer.to).toBe(1);
    expect(offer.get.cells).toEqual([9]);
    expect(offer.give.cells).toEqual([13]);
    expect(offer.give.cash).toBeGreaterThanOrEqual(0);
  });

  it('rejects every offer it gets', () => {
    const s = apply(own(own(started(3), 0, [1]), 1, [3]), {
      type: 'TRADE_OFFER',
      by: 1,
      to: 0,
      give: { cash: 90, cells: [], jailPass: 0 },
      get: { cash: 0, cells: [1], jailPass: 0 },
    } as Omit<Action, 'seq'>);
    const input = inputFor(s, 0, { kind: 'tradeReply', offerId: s.lastOfferId });
    expect(createSwapfitBot().decide(input).type).toBe('TRADE_REJECT');
  });
});
