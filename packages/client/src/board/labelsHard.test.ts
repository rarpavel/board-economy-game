/**
 * Re-audit r4 i1 M1: the zoom buttons stand over the overview's chips and group names too. A name with no spot off
 * the tiles and off a soft blocker (a token) fell back to one under the buttons; the page's controls now never are a
 * spot, in the overview and zoomed in alike.
 */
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

describe('names never under the page controls', () => {
  it('keeps every name off a control, even where the soft blockers leave no other spot', () => {
    // A control the size of the zoom column over the right side, and the same rect as a soft blocker everywhere
    // else: the old fallback put the names it covers under it.
    const control: Placed = { x: 470, y: 120, w: 130, h: 260 };
    const soft: Placed[] = [{ x: 0, y: 0, w: 600, h: 500 }];
    for (const zoomed of [false, true]) {
      const spots = placeLabels(
        boxes,
        flat,
        view,
        1,
        geo.tiles,
        undefined,
        [...soft, control],
        zoomed,
        [control],
      );
      for (const p of spots.values()) if (p != null) expect(overlaps(p, control)).toBe(false);
    }
  });

  it('places the same names as before when there is no control', () => {
    const a = placeLabels(boxes, flat, view, 1, geo.tiles);
    const b = placeLabels(boxes, flat, view, 1, geo.tiles, undefined, [], false, []);
    expect([...b.entries()]).toEqual([...a.entries()]);
  });
});
