/** Re-audit r3 i1 M1, M3: group names on a small board in «Назви»; zoomed-in names lie on or by their own tile. */
import { describe, expect, it } from 'vitest';
import { islandGeometry } from './island.ts';
import {
  groupRuns,
  labelAnchor,
  leaderStart,
  placeLabels,
  type LabelBox,
  type LabelCell,
  type Placed,
} from './labels.ts';

const geo = islandGeometry(600, 500, 12);
const view = { width: 1200, height: 1000 };
/** The camera at ×2 around the island's middle. */
const zoom = { scale: 2, x: 0, y: 0 };

const boxes: LabelBox[] = geo.tiles.map((_, cell) => {
  const anchor = labelAnchor(geo, cell);
  if (anchor === null) throw new Error('no anchor');
  return { cell, anchor, w: 110, h: 18 };
});

const overlaps = (a: Placed, b: Placed): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('groupRuns', () => {
  it('joins the properties of one group, skipping the cells between them', () => {
    const cell = (kind: string, group?: string): LabelCell => ({
      name: 'x',
      kind,
      color: group === undefined ? null : 1,
      ...(group === undefined ? {} : { group }),
    });
    const cells = [
      cell('start'),
      cell('property', 'Поділля'),
      cell('event'),
      cell('property', 'Поділля'),
      cell('infra', ''),
      cell('property', 'Полісся'),
    ];
    const runs = groupRuns(cells);
    expect(runs.get(1)).toEqual([1, 3]);
    expect(runs.get(3)).toEqual([1, 3]);
    expect(runs.get(5)).toEqual([5]);
    expect(runs.has(0)).toBe(false);
    expect(runs.has(4)).toBe(false);
  });
});

describe('placeLabels on a zoomed camera (onTile)', () => {
  const near = placeLabels(boxes, zoom, view, 1, geo.tiles, undefined, [], true);

  it('keeps every shown name next to its own tile: no long leader across the plaza', () => {
    let shown = 0;
    for (const b of boxes) {
      const p = near.get(b.cell);
      if (p == null) continue;
      shown++;
      const ex = b.anchor.edge.x * zoom.scale + zoom.x;
      const ey = b.anchor.edge.y * zoom.scale + zoom.y;
      const from = leaderStart(p, ex, ey, 0);
      const gap = from === null ? 0 : Math.hypot(from.x - ex, from.y - ey);
      // A row out and half a pill along at most (the overview allows a pill and four rows).
      expect(gap).toBeLessThanOrEqual(2 * (b.h + 2) + b.w / 2);
    }
    expect(shown).toBeGreaterThan(boxes.length / 2);
  });

  it('never puts a name over what is blocked (a building): it hides instead', () => {
    const cell = 3;
    const first = near.get(cell);
    if (first == null) throw new Error('no spot');
    const blocker = { x: first.x - 60, y: first.y - 60, w: first.w + 120, h: first.h + 120 };
    const moved = placeLabels(boxes, zoom, view, 1, geo.tiles, undefined, [blocker], true).get(
      cell,
    );
    if (moved != null) expect(overlaps(moved, blocker)).toBe(false);
  });

  it('leaves the overview as it was', () => {
    const a = placeLabels(boxes, { scale: 1, x: 0, y: 0 }, view, 1, geo.tiles);
    const b = placeLabels(
      boxes,
      { scale: 1, x: 0, y: 0 },
      view,
      1,
      geo.tiles,
      undefined,
      [],
      false,
    );
    expect([...b.entries()]).toEqual([...a.entries()]);
  });
});
