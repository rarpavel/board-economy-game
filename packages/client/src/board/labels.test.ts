import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import { inQuad, islandGeometry } from './island.ts';
import {
  labelAnchor,
  labelRank,
  leaderStart,
  pillWidth,
  placeLabels,
  type LabelBox,
  type Placed,
} from './labels.ts';

const geo = islandGeometry(600, 500, 12);
const view = { width: 600, height: 500 };
const flat = { scale: 1, x: 0, y: 0 };

function boxes(w = 70, h = 18): LabelBox[] {
  return geo.tiles.map((_, cell) => {
    const anchor = labelAnchor(geo, cell);
    if (anchor === null) throw new Error('no anchor');
    return { cell, anchor, w, h };
  });
}

function overlap(a: Placed, b: Placed): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe('cell names (island plan I-L1)', () => {
  it('hangs a name under its tile where the tile faces up the screen, outside the shore elsewhere', () => {
    for (let cell = 0; cell < 32; cell++) {
      const a = labelAnchor(geo, cell);
      if (a === null) throw new Error('no anchor');
      // Never upwards, where the cell's own building rises.
      expect(a.dir.y).toBeGreaterThan(-0.36);
      expect(Math.hypot(a.dir.x, a.dir.y)).toBeCloseTo(1, 6);
    }
  });

  it('never puts a name on its own tile', () => {
    const spots = placeLabels(boxes(40, 14), flat, view, 1);
    for (const [cell, p] of spots) {
      if (p === null) continue;
      const q = geo.tiles[cell];
      if (q === undefined) throw new Error('no tile');
      const centre = { x: p.x + p.w / 2, y: p.y + p.h / 2 };
      expect(inQuad(q, centre)).toBe(false);
      expect(inQuad(q, geo.cells[cell] ?? centre)).toBe(true);
    }
  });

  it('shows no two names over each other and none across the canvas edge', () => {
    for (const [t, display] of [
      [flat, 1],
      [flat, 0.62],
      [{ scale: 1.6, x: -200, y: -250 }, 0.62],
      [{ scale: 2, x: -500, y: -300 }, 1.2],
    ] as const) {
      const shown = [...placeLabels(boxes(), t, view, display).values()].filter(
        (p): p is Placed => p !== null,
      );
      expect(shown.length).toBeGreaterThan(0);
      for (const p of shown) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.x + p.w).toBeLessThanOrEqual(view.width);
        expect(p.y + p.h).toBeLessThanOrEqual(view.height);
      }
      shown.forEach((a, i) => shown.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)));
    }
  });

  it('keeps one size on screen whatever the zoom', () => {
    const near = placeLabels(boxes(), { scale: 2, x: -300, y: -250 }, view, 1);
    const far = placeLabels(boxes(), flat, view, 1);
    const size = (m: Map<number, Placed | null>): number[] =>
      [...m.values()].flatMap((p) => (p === null ? [] : [p.w, p.h]));
    expect(new Set([...size(near), ...size(far)])).toEqual(new Set([70, 18]));
    // A canvas shown at half its size gets names twice as big in canvas px: the same on the page.
    const half = [...placeLabels(boxes(), flat, view, 0.5).values()].find((p) => p !== null);
    expect(half?.w).toBe(140);
  });

  it('hides the names of cells out of frame when the camera zooms in', () => {
    const t = { scale: 2, x: -600, y: -500 };
    const spots = placeLabels(boxes(), t, view, 1);
    geo.cells.forEach((c, cell) => {
      const sx = c.x * t.scale + t.x;
      const sy = c.y * t.scale + t.y;
      if (sx < -50 || sy < -50 || sx > view.width + 50 || sy > view.height + 50) {
        expect(spots.get(cell)).toBeNull();
      }
    });
  });

  it('gives a contested spot to the earlier name and moves the later one aside', () => {
    const [a, b] = boxes();
    if (a === undefined || b === undefined) throw new Error('no boxes');
    const twin = { ...b, anchor: a.anchor };
    const alone = placeLabels([a], flat, view, 1).get(a.cell);
    const spots = placeLabels([a, twin], flat, view, 1);
    const first = spots.get(a.cell);
    const second = spots.get(b.cell);
    expect(first).toEqual(alone);
    if (first == null || second == null) throw new Error('a name was hidden');
    expect(overlap(first, second)).toBe(false);
  });

  it('hides a name that finds no free spot', () => {
    const [a] = boxes();
    if (a === undefined) throw new Error('no boxes');
    const crowd = Array.from({ length: 12 }, (_, cell) => ({ ...a, cell }));
    const spots = [...placeLabels(crowd, flat, view, 1).values()];
    expect(spots.filter((p) => p === null).length).toBeGreaterThan(0);
  });

  it('shows every name of a pack in the desktop and tablet overview', () => {
    const config = createRulesetConfig(40, 4);
    for (const pack of ['ua', 'island']) {
      const file = join(import.meta.dirname, '../../../skins/packs', pack, '1.1.0/manifest.json');
      const cells = (
        JSON.parse(readFileSync(file, 'utf8')) as { cells: Record<string, { shortName: string }> }
      ).cells;
      for (const [w, h, margin, display] of [
        [600, 390, 34, 1.2],
        [600, 390, 34, 1],
        [600, 500, 12, 1],
      ] as const) {
        const g = islandGeometry(w, h, margin);
        const named = config.board.flatMap((c, cell) => {
          const anchor = labelAnchor(g, cell);
          const name = cells[String(cell)]?.shortName ?? '';
          // Bold 12 px Manrope is under 7.5 px a character.
          return c.kind === 'event' || c.kind === 'tax' || anchor === null
            ? []
            : [
                {
                  cell,
                  anchor,
                  w: pillWidth(name.length * 7.5, true),
                  h: 18,
                  rank: labelRank(c.kind === 'property' || c.kind === 'infra', anchor),
                },
              ];
        });
        named.sort((a, b) => a.rank - b.rank || a.cell - b.cell);
        const spots = placeLabels(named, flat, { width: w, height: h }, display, g.tiles);
        expect(
          [...spots]
            .filter(([, p]) => p === null)
            .map(([c]) => `${pack} ${w}x${h}@${display} ${c}`),
        ).toEqual([]);
      }
    }
  });

  it('draws a leader line only for a name pushed away from its tile, from the pill side nearest to it', () => {
    const p = { x: 100, y: 100, w: 60, h: 18 };
    expect(leaderStart(p, 130, 96, 8)).toBeNull();
    expect(leaderStart(p, 130, 60, 8)).toEqual({ x: 130, y: 100 });
    expect(leaderStart(p, 20, 150, 8)).toEqual({ x: 100, y: 118 });
  });

  it('leaves room for the group dot', () => {
    expect(pillWidth(50, true) - pillWidth(50, false)).toBe(11);
  });
});
