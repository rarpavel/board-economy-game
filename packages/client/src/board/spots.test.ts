import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { inQuad, islandGeometry, type Quad } from './island.ts';
import type { Config } from './model.ts';
import { ownerStrip } from './ownership.ts';
import type { Point } from './path.ts';
import { buildingSpot, levelPips, pipEdge, ROW_MAX, tileMiddle, tokenSpot } from './spots.ts';
import { tileShapes } from './tiles.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const geo = islandGeometry(600, 500, 12);
const shapes = tileShapes(geo, config);
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const gap = 9 * geo.unit;

describe('spots on a tile (plan I-T3)', () => {
  it('stands the building towards the outer edge and the tokens towards the inner one', () => {
    for (const { top } of shapes) {
      const outer = mid(top[0], top[1]);
      const inner = mid(top[2], top[3]);
      const b = buildingSpot(top);
      const t = tokenSpot(top, 0, 1, gap);
      expect(inQuad(top, b)).toBe(true);
      expect(inQuad(top, t)).toBe(true);
      expect(dist(b, outer)).toBeLessThan(dist(tileMiddle(top), outer));
      expect(dist(t, inner)).toBeLessThan(dist(tileMiddle(top), inner));
    }
  });

  it('puts up to three tokens in one row and the rest in a second row, none on the same spot', () => {
    const top = shapes[9]?.top as Quad;
    for (let n = 1; n <= 5; n++) {
      const spots = Array.from({ length: n }, (_, k) => tokenSpot(top, k, n, gap));
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++)
          expect(dist(spots[i] as Point, spots[j] as Point)).toBeGreaterThan(gap / 3);
      const inner = mid(top[2], top[3]);
      // Depth from the inner edge: q − inner = α·along + β·(middle − inner), solved for β.
      const m = tileMiddle(top);
      const al = {
        x: mid(top[1], top[2]).x - mid(top[0], top[3]).x,
        y: mid(top[1], top[2]).y - mid(top[0], top[3]).y,
      };
      const dv = { x: m.x - inner.x, y: m.y - inner.y };
      const det = al.x * dv.y - al.y * dv.x;
      const depth = (q: Point): number => (al.x * (q.y - inner.y) - al.y * (q.x - inner.x)) / det;
      for (const back of spots.slice(ROW_MAX))
        for (const f of spots.slice(0, ROW_MAX))
          expect(depth(back)).toBeGreaterThan(depth(f) + 0.3);
    }
  });

  it('puts the level pips on the edge strip nearer the viewer, inside it', () => {
    for (const { top, band } of shapes) {
      if (band === null) continue;
      const edge = pipEdge(top, band);
      const strip = ownerStrip(top);
      const y = (q: Quad): number => (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
      expect(y(edge)).toBe(Math.max(y(band), y(strip)));
      const { centres, radius } = levelPips(edge);
      expect(centres).toHaveLength(3);
      expect(radius).toBeGreaterThan(1);
      for (const c of centres) expect(inQuad(edge, c)).toBe(true);
    }
  });
});
