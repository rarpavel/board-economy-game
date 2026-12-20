import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { colorNumber } from '../design/tokens.ts';
import { cellAt, inQuad, islandGeometry } from './island.ts';
import type { Config } from './model.ts';
import type { Point } from './path.ts';
import { bandColors, bandSign, tileKind, tileShapes } from './tiles.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const geo = islandGeometry(600, 500, 12);
const shapes = tileShapes(geo, config);
const n = config.board.length;
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const group = (i: number): string | null => {
  const def = config.board[i];
  return def?.kind === 'property' ? def.group : null;
};

describe('island tiles (plan I-T1)', () => {
  it('joins the tiles of one group and leaves more sand between other neighbours', () => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = shapes[i]?.top;
      const b = shapes[j]?.top;
      if (a === undefined || b === undefined) throw new Error('no tile');
      const gap = dist(a[1], b[0]);
      const before = dist(geo.tiles[i]?.[1] as Point, geo.tiles[j]?.[0] as Point);
      if (group(i) !== null && group(i) === group(j)) expect(gap).toBeLessThan(1e-6);
      else expect(gap).toBeGreaterThan(before);
    }
  });

  it('keeps every cell centre on its painted tile and the hit test unchanged', () => {
    shapes.forEach((s, i) => {
      const c = geo.cells[i] as Point;
      expect(inQuad(s.top, c)).toBe(true);
      expect(cellAt(geo, c)).toBe(i);
    });
  });

  it('puts a band on the outer edge of objects and infrastructure only', () => {
    shapes.forEach((s, i) => {
      const kind = tileKind(config.board[i] as Config['board'][number]);
      if (kind === 'group' || kind === 'infra') {
        expect(s.band).not.toBeNull();
        expect(s.band?.[0]).toEqual(s.top[0]);
        expect(s.band?.[1]).toEqual(s.top[1]);
      } else expect(s.band).toBeNull();
    });
  });

  it('gives one colour per group, graphite to infrastructure and none to the rest', () => {
    const colors = bandColors(config);
    const byGroup = new Map<string, number | null>();
    config.board.forEach((def, i) => {
      const c = colors[i];
      if (def.kind === 'property') {
        expect(c).not.toBeNull();
        if (byGroup.has(def.group)) expect(c).toBe(byGroup.get(def.group));
        byGroup.set(def.group, c ?? null);
      } else if (def.kind === 'infra') expect(c).toBe(colorNumber('infra'));
      else expect(c).toBeNull();
    });
    expect(new Set(byGroup.values()).size).toBe(6);
  });

  it.each([
    [600, 500, 12],
    [600, 390, 34],
    [360, 560, 12],
  ])('keeps the sign inside its band on a %i × %i canvas', (w, h, margin) => {
    const g = islandGeometry(w, h, margin);
    for (const s of tileShapes(g, config)) {
      if (s.band === null) continue;
      const [a, b, c, d] = s.band;
      const depth = dist(
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 },
      );
      const { centre, size } = bandSign(s.band, g.unit);
      // The glyph is about 20 of the icon's 24 units.
      expect((size * 20) / 24).toBeLessThanOrEqual(depth + 1e-6);
      expect(inQuad(s.band, centre)).toBe(true);
    }
  });
});
