/** Re-audit r3 i2 M1: a drag keeps the drawn island in the visible band (a phone's canvas is mostly water). */
import { describe, expect, it } from 'vitest';
import { Camera } from './camera.ts';

/** A phone: full-screen canvas, the island 390×250 in its middle, HUD 130 px on top and a dock of 200 px below. */
function phone(): Camera {
  const c = new Camera({ width: 390, height: 844 });
  c.setContent({ width: 390, height: 250 });
  c.setSafeArea({ top: 130, right: 0, bottom: 200, left: 0 });
  c.snap();
  return c;
}

/** The island's drawn part on the page now: top and bottom, in view px. */
function islandY(c: Camera): [number, number] {
  const t = c.transform();
  return [(844 / 2 - 125) * t.scale + t.y, (844 / 2 + 125) * t.scale + t.y];
}

describe('a drag keeps the island in the visible band', () => {
  it('cannot drag the island under the dock', () => {
    const c = phone();
    c.zoomAt(1.6, 195, 420, 2.4, true);
    c.panBy(0, 5000);
    const [top, bottom] = islandY(c);
    const size = bottom - top;
    // The band is 130…644; a quarter of the island may leave it, no more.
    expect(bottom).toBeLessThanOrEqual(644 + size / 4 + 0.5);
    c.panBy(0, -10_000);
    expect(islandY(c)[0]).toBeGreaterThanOrEqual(130 - size / 4 - 0.5);
  });

  it('still moves with the finger inside the band', () => {
    const c = phone();
    c.zoomAt(1.6, 195, 420, 2.4, true);
    const before = c.transform().y;
    c.panBy(0, -40);
    expect(c.transform().y - before).toBeCloseTo(-40);
  });

  it('zoomed past the band, the island covers it but for a quarter', () => {
    const c = phone();
    c.zoomAt(2.4, 195, 420, 2.4, true);
    c.panBy(-5000, 0);
    const t = c.transform();
    const right = (390 / 2 + 195) * t.scale + t.x;
    expect(right).toBeGreaterThanOrEqual(390 - 390 / 4 - 0.5);
  });

  it('a look a pick left outside the band does not jump at the first drag', () => {
    for (const zoom of [1.6, 2.4]) {
      const c = phone();
      // A pick on the top row: lookAt is not kept to the band.
      c.lookAt(195, 300, zoom);
      c.snap();
      const before = c.transform().y;
      c.panBy(0, 1);
      // The board follows the finger (1 px down) or holds; never a jump against it.
      expect(c.transform().y - before).toBeGreaterThanOrEqual(-0.001);
      expect(c.transform().y - before).toBeLessThanOrEqual(1.001);
    }
  });
});
