import { describe, expect, it } from 'vitest';
import { islandGeometry } from './island.ts';
import { labelAnchor, placeLabels, type LabelBox } from './labels.ts';

/** Round 2 plan H13: names keep out of what the HUD, the rail and the side column cover. */
describe('cell names within the safe area', () => {
  const geo = islandGeometry(600, 300, 12);
  const view = { width: 600, height: 300 };
  const flat = { scale: 1, x: 0, y: 0 };
  const boxes: LabelBox[] = geo.tiles.map((_, cell) => {
    const anchor = labelAnchor(geo, cell);
    if (anchor === null) throw new Error('no anchor');
    return { cell, anchor, w: 40, h: 14 };
  });
  const safe = { top: 40, right: 120, bottom: 0, left: 60 };

  it('places every shown name inside the safe part of the canvas', () => {
    const spots = placeLabels(boxes, flat, view, 1, geo.tiles, safe);
    let shown = 0;
    for (const p of spots.values()) {
      if (p === null) continue;
      shown++;
      expect(p.x).toBeGreaterThanOrEqual(safe.left - 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(safe.top - 1e-6);
      expect(p.x + p.w).toBeLessThanOrEqual(view.width - safe.right + 1e-6);
      expect(p.y + p.h).toBeLessThanOrEqual(view.height - safe.bottom + 1e-6);
    }
    expect(shown).toBeGreaterThan(0);
  });

  it('is the whole canvas without one', () => {
    const plain = placeLabels(boxes, flat, view, 1, geo.tiles);
    const none = placeLabels(boxes, flat, view, 1, geo.tiles, {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    });
    expect([...none.entries()]).toEqual([...plain.entries()]);
  });
});
