import { describe, expect, it } from 'vitest';
import { Camera } from './camera.ts';
import { ZOOM } from './timing.ts';

const VIEW = { width: 600, height: 390 };

/** Where a world point lands in the view for the camera's current transform. */
function onScreen(cam: Camera, x: number, y: number): { x: number; y: number } {
  const t = cam.transform();
  return { x: t.x + x * t.scale, y: t.y + y * t.scale };
}

describe('camera inset: a decision card over the bottom of the board (Z1, #92)', () => {
  it('without an inset nothing changes', () => {
    const cam = new Camera(VIEW);
    cam.lookAt(300, 200, ZOOM);
    cam.snap();
    const before = cam.transform();
    cam.setInset(0);
    cam.snap();
    expect(cam.transform()).toEqual(before);
  });

  it('a cell near the bottom edge stays above the card, centred in the strip left when it can be', () => {
    const cam = new Camera(VIEW);
    const cell = { x: 300, y: 370 };
    const inset = 290;
    cam.lookAt(cell.x, cell.y, ZOOM);
    cam.setInset(inset);
    cam.snap();
    const p = onScreen(cam, cell.x, cell.y);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeLessThanOrEqual(VIEW.height - inset);
    // Away from the edge the look is centred in that strip.
    cam.lookAt(cell.x, 250, ZOOM);
    cam.snap();
    expect(onScreen(cam, cell.x, 250).y).toBeCloseTo((VIEW.height - inset) / 2, 0);
  });

  it('the overview keeps the whole board in place, top included', () => {
    const cam = new Camera(VIEW);
    cam.overview();
    cam.setInset(332);
    cam.snap();
    expect(cam.transform()).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it('the board top never comes down past the view top', () => {
    const cam = new Camera(VIEW);
    cam.lookAt(300, 10, ZOOM);
    cam.setInset(200);
    cam.snap();
    expect(cam.transform().y).toBeLessThanOrEqual(0);
  });

  it('eases in with the camera and leaves a strip even for a tall card', () => {
    const cam = new Camera(VIEW);
    cam.lookAt(300, 370, ZOOM);
    cam.snap();
    cam.setInset(10_000);
    expect(cam.step(16)).toBe(true);
    let t = 0;
    while (cam.step(16) && t < 5000) t += 16;
    const p = onScreen(cam, 300, 370);
    expect(p.y).toBeGreaterThan(0);
    expect(p.y).toBeLessThan(VIEW.height * 0.15);
  });

  it('reduced and none modes jump', () => {
    const cam = new Camera(VIEW);
    cam.setMode('none');
    cam.lookAt(300, 370, ZOOM);
    cam.setInset(200);
    expect(cam.step(16)).toBe(false);
    expect(onScreen(cam, 300, 370).y).toBeLessThanOrEqual(VIEW.height - 200);
  });
});
