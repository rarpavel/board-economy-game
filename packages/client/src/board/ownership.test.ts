import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { islandGeometry, inQuad } from './island.ts';
import type { CellView, Config } from './model.ts';
import { heldRuns, ownerStrip, runOutline } from './ownership.ts';
import { tileShapes } from './tiles.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const geo = islandGeometry(600, 500, 12);
const shapes = tileShapes(geo, config);
const groupOf = (g: string): number[] =>
  config.board.flatMap((d, i) => (d.kind === 'property' && d.group === g ? [i] : []));
const cells = (owner: (i: number) => number | null): CellView[] =>
  config.board.map((_, i) => ({
    index: i,
    colorToken: null,
    corner: false,
    owner: owner(i),
    level: 0,
    mortgaged: false,
    tokens: [],
  }));

describe('ownership on the tiles (plan I-T2)', () => {
  it('finds a group held whole by one player, split into runs where an event cuts it', () => {
    const b = groupOf('B');
    const a = groupOf('A');
    const runs = heldRuns(
      cells((i) => (b.includes(i) ? 2 : a.includes(i) ? 3 : null)),
      config,
    );
    expect(runs).toContainEqual({ owner: 2, cells: b });
    // A is 1, (event), 3, 4 on the base board: two runs, both player 3.
    expect(runs.filter((r) => r.owner === 3).flatMap((r) => r.cells)).toEqual(a);
    expect(runs.filter((r) => r.owner === 3).length).toBe(2);
  });

  it('does not count a group split between players or partly free', () => {
    const b = groupOf('B');
    expect(
      heldRuns(
        cells((i) => (i === b[0] ? 1 : b.includes(i) ? 2 : null)),
        config,
      ),
    ).toEqual([]);
    expect(
      heldRuns(
        cells((i) => (i === b[0] || i === b[1] ? 1 : null)),
        config,
      ),
    ).toEqual([]);
  });

  it('puts the owner strip on the inner edge, inside the tile and clear of the group band', () => {
    for (const s of shapes) {
      const strip = ownerStrip(s.top);
      expect(strip[2]).toEqual(s.top[2]);
      expect(strip[3]).toEqual(s.top[3]);
      const mid = { x: (strip[0].x + strip[2].x) / 2, y: (strip[0].y + strip[2].y) / 2 };
      expect(inQuad(s.top, mid)).toBe(true);
      if (s.band !== null) expect(inQuad(s.band, mid)).toBe(false);
    }
  });

  it('outlines a run along its outer edges and back along its inner edges', () => {
    const b = groupOf('B');
    const outline = runOutline(shapes, b);
    expect(outline).toHaveLength(b.length * 4);
    expect(outline[0]).toEqual(shapes[b[0] as number]?.top[0]);
    expect(outline.at(-1)).toEqual(shapes[b[0] as number]?.top[3]);
  });
});
