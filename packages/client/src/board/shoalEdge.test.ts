/** Re-audit r6 i1 M1: the shoal's rings ease into the canvas instead of ending in its straight edge. */
import { describe, expect, it } from 'vitest';
import { easedRings } from './atmosphere.ts';
import { boardIsland } from './boardView.ts';

type P = { readonly x: number; readonly y: number };
const pairs = (flat: readonly number[]): P[] =>
  Array.from({ length: flat.length / 2 }, (_, k) => ({
    x: flat[2 * k] ?? 0,
    y: flat[2 * k + 1] ?? 0,
  }));

// Phone upright, tablet upright, a landscape phone: the shapes where the rings ran past a side.
const SIZES = [
  [390, 600],
  [780, 1000],
  [844, 300],
] as const;

describe('shoal rings at the canvas edge (re-audit r6 i1 M1)', () => {
  for (const [w, h] of SIZES) {
    it(`${w}×${h}: every ring stops short of the edge`, () => {
      const geo = boardIsland(w, h);
      for (const flat of easedRings(geo.shoal, geo.cliff, w, h)) {
        for (const p of pairs(flat)) {
          expect(p.x).toBeGreaterThan(2);
          expect(p.x).toBeLessThan(w - 2);
          expect(p.y).toBeGreaterThan(2);
          expect(p.y).toBeLessThan(h - 2);
        }
      }
    });

    it(`${w}×${h}: rings keep their order and stay put where they have room`, () => {
      const geo = boardIsland(w, h);
      const eased = easedRings(geo.shoal, geo.cliff, w, h).map(pairs);
      geo.cliff.forEach((foot, k) => {
        const dist = eased.map((r) => Math.hypot((r[k]?.x ?? 0) - foot.x, (r[k]?.y ?? 0) - foot.y));
        for (let i = 1; i < dist.length; i++)
          expect(dist[i - 1]).toBeGreaterThanOrEqual((dist[i] ?? 0) - 1e-9);
      });
      geo.shoal.forEach((ring, i) =>
        ring.forEach((p, k) => {
          const far = Math.min(p.x, w - p.x, p.y, h - p.y) > 120;
          const q = eased[i]?.[k];
          if (far && geo.shoal[0]?.[k] !== undefined) {
            const o = geo.shoal[0][k];
            if (Math.min(o.x, w - o.x, o.y, h - o.y) > 120) {
              expect(q?.x).toBeCloseTo(p.x, 9);
              expect(q?.y).toBeCloseTo(p.y, 9);
            }
          }
        }),
      );
    });
  }
});
