/**
 * Re-audit r5 i1 M1 and L1. On a 640×360 phone's island «Назви» showed six group pills that did not fit, some in the
 * screen's corners: a board this small names only the groups that matter now. And a chip with no spot left on its
 * side (the zoom buttons took the right shore) hid instead of moving to the tile's other side.
 */
import { describe, expect, it } from 'vitest';
import { islandGeometry } from './island.ts';
import {
  focusRunCells,
  groupRuns,
  labelAnchor,
  oppositeAnchor,
  placeLabels,
  type LabelBox,
  type LabelCell,
  type Placed,
} from './labels.ts';

const geo = islandGeometry(600, 500, 12);
const view = { width: 600, height: 500 };
const flat = { scale: 1, x: 0, y: 0 };

describe('the tile side opposite a name', () => {
  it('is the other edge of the tile, facing the other way', () => {
    for (let cell = 0; cell < geo.tiles.length; cell++) {
      const a = labelAnchor(geo, cell);
      const b = oppositeAnchor(geo, cell);
      if (a === null || b === null) throw new Error('no anchor');
      expect(b.dir.x).toBeCloseTo(-a.dir.x);
      expect(b.dir.y).toBeCloseTo(-a.dir.y);
      expect(Math.hypot(b.edge.x - a.edge.x, b.edge.y - a.edge.y)).toBeGreaterThan(1);
    }
  });
});

describe('a chip with no spot on its side', () => {
  it('moves to the other side of its tile instead of hiding', () => {
    const cell = 5;
    const anchor = labelAnchor(geo, cell);
    const alt = oppositeAnchor(geo, cell);
    if (anchor === null || alt === null) throw new Error('no anchor');
    const box: LabelBox = { cell, anchor, w: 30, h: 17 };
    // A control over the anchor's side of the tile, wide enough to take every spot there.
    const e = anchor.edge;
    const control: Placed = {
      x: e.x + Math.min(0, anchor.dir.x) * 200 - 2,
      y: e.y + Math.min(0, anchor.dir.y) * 200 - 2,
      w: Math.abs(anchor.dir.x) * 200 + 4 + (Math.abs(anchor.dir.x) < 0.4 ? 200 : 0),
      h: Math.abs(anchor.dir.y) * 200 + 4 + (Math.abs(anchor.dir.y) < 0.4 ? 200 : 0),
    };
    const hidden = placeLabels([box], flat, view, 1, geo.tiles, undefined, [], false, [control]);
    expect(hidden.get(cell)).toBeNull();
    const moved = placeLabels([{ ...box, alt }], flat, view, 1, geo.tiles, undefined, [], false, [
      control,
    ]).get(cell);
    expect(moved).not.toBeNull();
    expect(moved?.edge).toEqual(alt.edge);
  });

  it('keeps its own side where that side has room', () => {
    const cell = 5;
    const anchor = labelAnchor(geo, cell);
    const alt = oppositeAnchor(geo, cell);
    if (anchor === null || alt === null) throw new Error('no anchor');
    const box: LabelBox = { cell, anchor, w: 30, h: 17 };
    const plain = placeLabels([box], flat, view, 1, geo.tiles).get(cell);
    const withAlt = placeLabels([{ ...box, alt }], flat, view, 1, geo.tiles).get(cell);
    expect(withAlt).toEqual(plain);
    expect(withAlt?.edge).toBeUndefined();
  });
});

describe('group names on a small board', () => {
  const cells: LabelCell[] = [
    { name: 'Старт', kind: 'corner', color: null },
    { name: 'A1', kind: 'property', color: 1, group: 'Галичина' },
    { name: 'A2', kind: 'property', color: 1, group: 'Галичина' },
    { name: 'Подія', kind: 'event', color: null },
    { name: 'B1', kind: 'property', color: 2, group: 'Поділля' },
    { name: 'B2', kind: 'property', color: 2, group: 'Поділля' },
  ];
  const runs = groupRuns(cells);

  it('keeps the groups of the focus cells only', () => {
    expect([...(focusRunCells(runs, [2]) ?? [])].sort()).toEqual([1, 2]);
    expect([...(focusRunCells(runs, [1, 4]) ?? [])].sort()).toEqual([1, 2, 4, 5]);
  });

  it('keeps every group when no focus cell has one', () => {
    expect(focusRunCells(runs, [])).toBeNull();
    expect(focusRunCells(runs, [0, 3])).toBeNull();
  });
});
