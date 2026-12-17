import { describe, expect, it } from 'vitest';
import { boardGeometry, forwardPath } from './path.ts';

describe('closed path (one template for all skins)', () => {
  const geo = boardGeometry(540, 540, 40);

  it('has 32 cells inside the box, evenly spaced along the road', () => {
    expect(geo.cells).toHaveLength(32);
    for (const p of geo.cells) {
      expect(p.x).toBeGreaterThanOrEqual(40 - 1e-6);
      expect(p.x).toBeLessThanOrEqual(500 + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(40 - 1e-6);
      expect(p.y).toBeLessThanOrEqual(500 + 1e-6);
    }
    const gaps = geo.cells.map((p, i) => {
      const q = geo.cells[(i + 1) % 32] ?? p;
      return Math.hypot(q.x - p.x, q.y - p.y);
    });
    // Equal arc lengths in the world; the isometric projection squeezes some sides.
    expect(Math.min(...gaps)).toBeGreaterThan(20);
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(2.2);
  });

  it('is closed: the last cell is next to the first', () => {
    const first = geo.cells[0];
    const last = geo.cells[31];
    if (first === undefined || last === undefined) throw new Error('no cells');
    expect(Math.hypot(first.x - last.x, first.y - last.y)).toBeLessThan(geo.cellLength * 2.2);
  });

  it('is deterministic', () => {
    expect(boardGeometry(540, 540, 40)).toEqual(geo);
  });

  it('walks forward and wraps past the start', () => {
    expect(forwardPath(3, 6)).toEqual([3, 4, 5, 6]);
    expect(forwardPath(30, 2)).toEqual([30, 31, 0, 1, 2]);
    expect(forwardPath(5, 5)).toEqual([5]);
  });
});
