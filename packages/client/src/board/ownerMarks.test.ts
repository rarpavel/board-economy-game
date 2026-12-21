/** Round-2 audit, island-1 H3/H4 and island-1 H5 / island-4 M3: the owner's marks give way to the group's colour. */
import { createRulesetConfig } from '@rollisle/engine';
import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { drawEdgeVignette, VIGNETTE_FADE } from './atmosphere.ts';
import { islandGeometry, inQuad } from './island.ts';
import type { Config } from './model.ts';
import { CANT_DEPTH, OWNER_DEPTH, ownerCant, ownerStrip } from './ownership.ts';
import { buildingSpot, flagSpot, tileMiddle } from './spots.ts';
import { tileShapes } from './tiles.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const geo = islandGeometry(600, 500, 12);
const shapes = tileShapes(geo, config);

describe('owner cant (island-1 H3)', () => {
  it('is a narrow cant on the inner edge, inside the inner strip that carries the group colour', () => {
    expect(CANT_DEPTH).toBeLessThan(OWNER_DEPTH / 2);
    for (const s of shapes) {
      const cant = ownerCant(s.top);
      const strip = ownerStrip(s.top);
      expect(cant[2]).toEqual(s.top[2]);
      expect(cant[3]).toEqual(s.top[3]);
      const mid = { x: (cant[0].x + cant[2].x) / 2, y: (cant[0].y + cant[2].y) / 2 };
      expect(inQuad(strip, mid)).toBe(true);
    }
  });
});

describe('flag spot (island-1 H4)', () => {
  it('stands on the tile, aside from the middle and from the building', () => {
    for (const s of shapes) {
      const f = flagSpot(s.top);
      expect(inQuad(s.top, f)).toBe(true);
      const m = tileMiddle(s.top);
      const b = buildingSpot(s.top);
      const len = Math.hypot(s.top[1].x - s.top[0].x, s.top[1].y - s.top[0].y);
      expect(Math.hypot(f.x - m.x, f.y - m.y)).toBeGreaterThan(len * 0.25);
      expect(Math.hypot(f.x - b.x, f.y - b.y)).toBeGreaterThan(len * 0.25);
    }
  });
});

describe('edge vignette seams (island-1 H5, island-4 M3)', () => {
  it('lays the bands of an edge edge to edge, with no overlap', () => {
    const g = new Graphics();
    const xs: Array<[number, number]> = [];
    const rect = g.rect.bind(g);
    g.rect = (x: number, y: number, w: number, h: number): Graphics => {
      xs.push([x, x + w]);
      return rect(x, y, w, h);
    };
    drawEdgeVignette(g, 844, 390, { top: 0, right: 0, bottom: 0, left: 90 }, 0);
    xs.sort((a, b) => a[0] - b[0]);
    expect(xs[0]?.[0]).toBeCloseTo(0, 6);
    expect(xs.at(-1)?.[1]).toBeCloseTo(90 + VIGNETTE_FADE, 6);
    for (let i = 1; i < xs.length; i++) expect(xs[i]?.[0]).toBeCloseTo(xs[i - 1]?.[1] ?? NaN, 6);
  });
});
