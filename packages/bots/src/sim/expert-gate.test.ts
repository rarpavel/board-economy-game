import { describe, expect, it } from 'vitest';
import { EXPERT_CELLS, playCell } from './gate.ts';
import { seededRng } from './rng.ts';

describe('#98 gate: the expert level (spec §25 З900)', () => {
  it('has its cells and bands', () => {
    expect(EXPERT_CELLS.map((c) => [c.id, c.players, c.bots, c.measure, c.band])).toEqual([
      ['T2', 2, 'expert', 'bots', [45, 100]],
      ['T3', 3, 'expert', 'bots', [70, 100]],
      ['T4', 4, 'expert', 'bots', [80, 100]],
      ['T5', 5, 'expert', 'bots', [84, 100]],
      ['P4', 4, 'expert', 'focus', null],
      ['K4', 4, 'expert', 'focus', [0, 30]],
      ['G4', 4, 'expert', 'noBuild', [0, 10]],
    ]);
  });

  it('three expert bots beat a medium one far more often than their fair three quarters', () => {
    const cell = EXPERT_CELLS.find((c) => c.id === 'T4');
    if (cell === undefined) throw new Error('no T4');
    expect(playCell(cell, 40, seededRng(4)).share).toBeGreaterThan(75);
  }, 60_000);
});
