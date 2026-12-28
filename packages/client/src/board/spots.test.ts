import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { inQuad, islandGeometry, type Quad } from './island.ts';
import type { Config } from './model.ts';
import { ownerStrip } from './ownership.ts';
import type { Point } from './path.ts';
import {
  buildingSpot,
  CROWD_MAX,
  levelPips,
  pipEdge,
  tileMiddle,
  tokenSize,
  tokenSpot,
} from './spots.ts';
import { tileShapes } from './tiles.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const geo = islandGeometry(600, 500, 12);
const shapes = tileShapes(geo, config);
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** A pawn's width on the board. */
const width = 15 * geo.unit;

describe('spots on a tile (plan I-T3)', () => {
  it('stands the building towards the outer edge and the tokens towards the inner one', () => {
    for (const { top } of shapes) {
      const outer = mid(top[0], top[1]);
      const inner = mid(top[2], top[3]);
      const b = buildingSpot(top);
      const t = tokenSpot(top, 0, 1, width);
      expect(inQuad(top, b)).toBe(true);
      expect(inQuad(top, t)).toBe(true);
      expect(dist(b, outer)).toBeLessThan(dist(tileMiddle(top), outer));
      expect(dist(t, inner)).toBeLessThan(dist(tileMiddle(top), inner));
    }
  });

  it('shows every token of a shared cell on every side of the island, the front one lowest', () => {
    for (const [cell, { top }] of shapes.entries())
      for (let n = 2; n <= CROWD_MAX; n++) {
        const spots = Array.from({ length: n }, (_, k) => tokenSpot(top, k, n, width));
        for (const [i, a] of spots.entries()) {
          if (i > 0) expect(a.y).toBeLessThan((spots[0] as Point).y);
          // Beside each other, or far enough behind that the head stands over the one in front.
          for (const b of spots.slice(i + 1))
            expect(
              Math.abs(a.x - b.x) >= 0.45 * width || Math.abs(a.y - b.y) >= 0.6 * width,
              `cell ${cell}, ${n} tokens`,
            ).toBe(true);
        }
        // The group as a whole stands on its own tile.
        const middle = {
          x: spots.reduce((x, q) => x + q.x, 0) / n,
          y: spots.reduce((y, q) => y + q.y, 0) / n,
        };
        expect(inQuad(top, middle), `cell ${cell}, ${n} tokens`).toBe(true);
      }
  });

  it('keeps a lone token at its size and makes a crowd smaller, the front one the biggest', () => {
    expect(tokenSize(0, 1, 1.3)).toBe(1.3);
    for (let n = 2; n <= CROWD_MAX; n++) {
      expect(tokenSize(0, n, 1.3)).toBeLessThan(1.3);
      for (let k = 1; k < n; k++) expect(tokenSize(k, n, 1.3)).toBeLessThan(tokenSize(0, n, 1.3));
      // Never bigger than the figure on its own.
      expect(tokenSize(0, n, 0.8)).toBeLessThanOrEqual(0.8);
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
