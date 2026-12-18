import { describe, expect, it } from 'vitest';
import { cellAt, inQuad, islandGeometry } from './island.ts';

describe('island diorama geometry (artboard B01)', () => {
  const geo = islandGeometry(600, 500, 12);

  it('fits the island with its cliff into the box', () => {
    for (const p of [...geo.shore, ...geo.cliff]) {
      expect(p.x).toBeGreaterThanOrEqual(12 - 1e-6);
      expect(p.x).toBeLessThanOrEqual(588 + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(12 - 1e-6);
      expect(p.y).toBeLessThanOrEqual(488 + 1e-6);
    }
  });

  it('has a tile per cell with the cell centre on it, and none overlapping its neighbour', () => {
    expect(geo.tiles).toHaveLength(32);
    geo.tiles.forEach((q, i) => {
      const c = geo.cells[i];
      if (c === undefined) throw new Error('no cell');
      expect(inQuad(q, c)).toBe(true);
      expect(cellAt(geo, c)).toBe(i);
      const next = geo.cells[(i + 1) % 32];
      if (next === undefined) throw new Error('no cell');
      expect(inQuad(q, next)).toBe(false);
    });
  });

  it('keeps tiles big enough to tap: the short side is at least a fifth of the long one', () => {
    for (const q of geo.tiles) {
      const sides = q.map((p, k) => {
        const n = q[(k + 1) % 4] ?? p;
        return Math.hypot(n.x - p.x, n.y - p.y);
      });
      expect(Math.min(...sides)).toBeGreaterThan(geo.unit * 8);
    }
  });

  it('finds no cell on the water or the plaza', () => {
    expect(cellAt(geo, { x: 2, y: 2 })).toBeNull();
    expect(cellAt(geo, geo.centre)).toBeNull();
  });

  it('paints far cells first', () => {
    const ys = geo.order.map((i) => geo.cells[i]?.y ?? 0);
    expect(ys[0]).toBeLessThan(ys[31] ?? 0);
    expect([...geo.order].sort((a, b) => a - b)).toEqual(Array.from({ length: 32 }, (_, i) => i));
  });

  it('puts every label outside the shore side of its tile', () => {
    geo.labels.forEach((l, i) => {
      const c = geo.cells[i];
      if (c === undefined) throw new Error('no cell');
      const out = Math.hypot(l.x - geo.centre.x, l.y - geo.centre.y);
      const cell = Math.hypot(c.x - geo.centre.x, c.y - geo.centre.y);
      expect(out).toBeGreaterThan(cell);
    });
  });

  it('is deterministic', () => {
    expect(islandGeometry(600, 500, 12)).toEqual(geo);
  });
});
