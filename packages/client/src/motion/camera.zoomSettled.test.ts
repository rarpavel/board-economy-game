/**
 * Nightly e2e board-gestures: a double tap left the cell 6–10 px from the finger. Its first tap picks the cell, whose
 * card comes in under the board and sets an inset that is still easing when the second tap zooms; the zoom kept the
 * point under the finger in that half-way frame, and the camera then settled in the final one.
 */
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

/** Board point under view point (x, y). */
function under(c: Camera, x: number, y: number): { x: number; y: number } {
  const t = c.transform();
  return { x: (x - t.x) / t.scale, y: (y - t.y) / t.scale };
}

describe('an eased zoom keeps its point in the frame the camera settles in', () => {
  it('a card inset still easing in does not slide the point from under the finger', () => {
    const c = phone();
    const [x, y] = [333, 410];
    const before = under(c, x, y);
    // The card of the first tap's cell: its inset has only begun to ease in when the second tap zooms.
    c.setInset(260);
    c.step(16);
    c.zoomAt(1.6, x, y, 2.4, false);
    for (let k = 0; k < 400; k++) c.step(16);
    expect(c.moving()).toBe(false);
    const t = c.transform();
    expect(Math.abs(before.x * t.scale + t.x - x)).toBeLessThan(1);
    expect(Math.abs(before.y * t.scale + t.y - y)).toBeLessThan(1);
  });

  it('a safe area still easing does not either', () => {
    const c = phone();
    const [x, y] = [200, 400];
    c.setSafeArea({ top: 100, right: 0, bottom: 260, left: 0 });
    c.step(16);
    // What the finger is on when the double tap lands, half-way through the ease.
    const before = under(c, x, y);
    c.zoomAt(1.6, x, y, 2.4, false);
    for (let k = 0; k < 400; k++) c.step(16);
    const t = c.transform();
    expect(Math.abs(before.x * t.scale + t.x - x)).toBeLessThan(1);
    expect(Math.abs(before.y * t.scale + t.y - y)).toBeLessThan(1);
  });
});
