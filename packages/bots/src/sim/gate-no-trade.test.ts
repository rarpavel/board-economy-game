import { describe, expect, it } from 'vitest';
import { cryptoRng } from './cli.ts';
import { formatGateReport, NO_TRADE_CELLS, playCell } from './gate.ts';

// Spec §25 З361 (D621; code audit r5 M1): a report-only cell for a person who never offers a trade.
describe('#98 gate: a person who never offers a trade vs easy bots', () => {
  it('is one report-only cell at a 4-player easy table', () => {
    expect(NO_TRADE_CELLS.map((c) => [c.id, c.players, c.bots, c.measure, c.band])).toEqual([
      ['N4', 4, 'easy', 'focus', null],
    ]);
  });

  it('plays and is reported without a verdict', () => {
    const cell = NO_TRADE_CELLS[0];
    if (cell === undefined) throw new Error('no cell');
    const r = playCell(cell, 2, cryptoRng);
    expect(r.pass).toBeNull();
    expect(formatGateReport([r], '2026-12-27')).toContain('| N4 |');
  });
});
