import { describe, expect, it } from 'vitest';
import { cellStep } from './boardView.ts';

describe('cellStep (re-audit r2 i2 M3: a pick is sized by the cell’s own step)', () => {
  const cells = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 14, y: 3 },
    { x: 0, y: 20 },
  ];

  it('is the step to the nearer neighbour along the road', () => {
    expect(cellStep(cells, 1)).toBeCloseTo(5);
    expect(cellStep(cells, 0)).toBeCloseTo(10);
  });

  it('wraps past the start', () => {
    expect(cellStep(cells, 3)).toBeCloseTo(20);
  });

  it('is 0 for a cell that is not on the board', () => {
    expect(cellStep(cells, 9)).toBe(0);
  });
});
