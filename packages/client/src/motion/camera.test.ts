import { describe, expect, it } from 'vitest';
import { Camera } from './camera.ts';
import { TIMING, ZOOM } from './timing.ts';

const VIEW = { width: 600, height: 390 };

function settle(cam: Camera, maxMs = 5000): number {
  let t = 0;
  while (cam.step(16) && t < maxMs) t += 16;
  return t;
}

describe('camera: a target and a critically damped spring (#88 decision 7)', () => {
  it('eases to a zoomed look without overshoot, within the prototype camera time', () => {
    const cam = new Camera(VIEW);
    cam.lookAt(500, 300, ZOOM);
    let maxZoom = 0;
    let maxX = 0;
    let t = 0;
    while (cam.step(16) && t < 5000) {
      t += 16;
      maxZoom = Math.max(maxZoom, cam.look.zoom);
      maxX = Math.max(maxX, cam.look.x);
    }
    expect(maxZoom).toBeLessThanOrEqual(ZOOM + 1e-6);
    expect(maxX).toBeLessThanOrEqual(500 + 1e-6);
    expect(cam.look.zoom).toBeCloseTo(ZOOM, 2);
    // Settles in about 1.5× the prototype camera move (420 ms).
    expect(t).toBeLessThan(TIMING.normal.cam * 2);
  });

  it('never shows past the board edges', () => {
    const cam = new Camera(VIEW);
    cam.lookAt(0, 0, ZOOM);
    cam.snap();
    const tr = cam.transform();
    expect(tr).toEqual({ x: 0, y: 0, scale: ZOOM });
    cam.lookAt(600, 390, ZOOM);
    cam.snap();
    const far = cam.transform();
    expect(far.x).toBeCloseTo(600 - 600 * ZOOM);
    expect(far.y).toBeCloseTo(390 - 390 * ZOOM);
    cam.overview();
    cam.snap();
    expect(cam.transform()).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it('follows a moving point and counts zoom in and out once each', () => {
    const cam = new Camera(VIEW);
    const p = { x: 100, y: 100 };
    cam.track(() => p, ZOOM);
    for (let i = 0; i < 60; i++) {
      p.x += 3;
      cam.step(16);
    }
    // Lag of a moving target stays small (≈ speed × 120 ms = 22 px).
    expect(Math.abs(cam.look.x - p.x)).toBeLessThan(30);
    cam.track(() => p, ZOOM);
    cam.overview();
    settle(cam);
    expect([cam.zoomIns, cam.zoomOuts]).toEqual([1, 1]);
  });

  it('reduced and none modes jump (no camera move)', () => {
    const cam = new Camera(VIEW);
    cam.setMode('reduced');
    cam.lookAt(300, 200, ZOOM);
    expect(cam.step(16)).toBe(false);
    expect(cam.look).toEqual({ x: 300, y: 200, zoom: ZOOM });
  });
});
