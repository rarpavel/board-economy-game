import { describe, expect, it } from 'vitest';
import { FRIENDS_TABLE_CELLS, formatGateReport, playCell } from './gate.ts';
import { seededRng } from './rng.ts';

describe('#98 gate in friends’ rooms (spec §25 З190)', () => {
  it('has the exploiter-with-a-friend cells against easy bots with their bands', () => {
    expect(FRIENDS_TABLE_CELLS.map((c) => [c.id, c.players, c.bots, c.measure, c.band])).toEqual([
      ['Y3', 3, 'easy', 'focus', [0, 64]],
      ['Y4', 4, 'easy', 'focus', [0, 58]],
      ['Y5', 5, 'easy', 'focus', [0, 55]],
    ]);
    expect(FRIENDS_TABLE_CELLS.every((c) => c.people && c.friend !== undefined)).toBe(true);
  });

  it('seats the friend as a second person and reports the cell', () => {
    const cell = FRIENDS_TABLE_CELLS.find((c) => c.id === 'Y3');
    if (cell === undefined) throw new Error('no Y3');
    const r = playCell(cell, 3, seededRng(5));
    expect(r.n).toBe(3);
    expect(formatGateReport([r], '2026-12-26')).toContain('| Y3 |');
  }, 60_000);
});
