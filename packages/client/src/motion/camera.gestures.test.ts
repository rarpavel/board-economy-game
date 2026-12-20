import { describe, expect, it } from 'vitest';
import { Camera } from './camera.ts';

const view = { width: 600, height: 400 };

/** Board point under view point (x, y). */
function under(c: Camera, x: number, y: number): { x: number; y: number } {
  const t = c.transform();
  return { x: (x - t.x) / t.scale, y: (y - t.y) / t.scale };
}

describe('camera gestures (island plan I-G1)', () => {
  it('a pinch zooms about the fingers: the board point under them stays there', () => {
    const c = new Camera(view);
    const before = under(c, 450, 300);
    c.zoomAt(1.5, 450, 300, 2, true);
    expect(c.look.zoom).toBeCloseTo(1.5);
    const after = under(c, 450, 300);
    expect(after.x).toBeCloseTo(before.x, 5);
    expect(after.y).toBeCloseTo(before.y, 5);
    expect(c.moving()).toBe(false);
  });

  it('zoom stays within 1 and the max; back at 1 it is the overview', () => {
    const c = new Camera(view);
    c.zoomAt(5, 100, 100, 2, true);
    expect(c.look.zoom).toBe(2);
    c.zoomAt(0.1, 100, 100, 2, true);
    expect(c.look.zoom).toBe(1);
    expect(c.transform()).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it('a wheel step (not immediate) eases to the zoom about the cursor', () => {
    const c = new Camera(view);
    const before = under(c, 500, 100);
    c.zoomAt(1.25, 500, 100, 2, false);
    expect(c.moving()).toBe(true);
    for (let k = 0; k < 200; k++) c.step(16);
    expect(c.look.zoom).toBeCloseTo(1.25, 2);
    const after = under(c, 500, 100);
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
  });

  it('a drag moves the board with the finger at once, and stops at the board edge', () => {
    const c = new Camera(view);
    c.zoomAt(2, 300, 200, 2, true);
    const t0 = c.transform();
    c.panBy(-40, 25);
    const t1 = c.transform();
    expect(t1.x - t0.x).toBeCloseTo(-40);
    expect(t1.y - t0.y).toBeCloseTo(25);
    // Far past the edge the board holds, and a drag back moves it at once (the look was not left beyond the edge).
    c.panBy(-5000, 0);
    const edge = c.transform();
    expect(edge.x).toBeCloseTo(600 - 1200);
    c.panBy(30, 0);
    expect(c.transform().x).toBeCloseTo(edge.x + 30);
  });

  it('a drag stops following a token', () => {
    const c = new Camera(view);
    let p = { x: 100, y: 100 };
    c.track(() => p, 2);
    c.snap();
    c.panBy(10, 0);
    p = { x: 400, y: 300 };
    c.step(16);
    expect(c.aim.x).not.toBeCloseTo(400);
  });
});

describe('camera gestures at the overview (island plan I-G1)', () => {
  it('a drag on the whole board neither moves it nor lets the look drift off the board', () => {
    const c = new Camera(view);
    c.panBy(-5000, 3000);
    expect(c.transform()).toEqual({ x: 0, y: 0, scale: 1 });
    expect(c.aim).toEqual({ x: 300, y: 200, zoom: 1 });
  });
});
