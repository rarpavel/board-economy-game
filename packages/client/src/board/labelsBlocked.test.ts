/** Re-audit r2 i2 L6, i1 M7: names keep off what stands over them (the phone's zoom buttons, the tokens). */
import { describe, expect, it } from 'vitest';
import { islandGeometry } from './island.ts';
import { labelAnchor, placeLabels, type LabelBox, type Placed } from './labels.ts';

const geo = islandGeometry(600, 500, 12);
const view = { width: 600, height: 500 };
const flat = { scale: 1, x: 0, y: 0 };

const boxes: LabelBox[] = geo.tiles.map((_, cell) => {
  const anchor = labelAnchor(geo, cell);
  if (anchor === null) throw new Error('no anchor');
  return { cell, anchor, w: 70, h: 18 };
});

const overlaps = (a: Placed, b: Placed): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('placeLabels with blocked rects', () => {
  it('moves a name off a rect that covers its first spot', () => {
    const free = placeLabels(boxes, flat, view, 1, geo.tiles);
    const cell = 5;
    const first = free.get(cell);
    if (first === null || first === undefined) throw new Error('no spot');
    const blocker = { x: first.x - 2, y: first.y - 2, w: first.w + 4, h: first.h + 4 };
    const moved = placeLabels(boxes, flat, view, 1, geo.tiles, undefined, [blocker]).get(cell);
    expect(moved).not.toBeNull();
    if (moved === null || moved === undefined) return;
    expect(overlaps(moved, blocker)).toBe(false);
  });

  it('places the same names as before when nothing is blocked', () => {
    const a = placeLabels(boxes, flat, view, 1, geo.tiles);
    const b = placeLabels(boxes, flat, view, 1, geo.tiles, undefined, []);
    expect([...b.entries()]).toEqual([...a.entries()]);
  });
});
