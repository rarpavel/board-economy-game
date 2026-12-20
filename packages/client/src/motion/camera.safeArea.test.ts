import { describe, expect, it } from 'vitest';
import { Camera, NO_SAFE_AREA } from './camera.ts';
import { ZOOM } from './timing.ts';

const VIEW = { width: 600, height: 500 };

function settled(cam: Camera): Camera {
  cam.snap();
  return cam;
}

describe('camera safe area (island plan I-R3)', () => {
  it('without one the transform is the plain one', () => {
    const a = settled(new Camera(VIEW));
    const b = new Camera(VIEW);
    b.setSafeArea(NO_SAFE_AREA);
    settled(b);
    expect(b.transform()).toEqual(a.transform());
    a.lookAt(100, 400, ZOOM);
    b.lookAt(100, 400, ZOOM);
    expect(settled(b).transform()).toEqual(settled(a).transform());
  });

  it('without one it is the formula from before I-R3, at every zoom and card inset', () => {
    for (const [x, y, zoom, inset] of [
      [300, 250, 1, 0],
      [80, 40, ZOOM, 0],
      [520, 470, ZOOM, 120],
      [300, 480, 2.4, 200],
    ] as const) {
      const cam = new Camera(VIEW);
      cam.setInset(inset);
      cam.lookAt(x, y, zoom);
      const t = settled(cam).transform();
      const { width: w, height: h } = VIEW;
      const slide = Math.min(Math.max((zoom - 1) / (ZOOM - 1), 0), 1);
      const visible = h - inset * slide;
      expect(t.scale).toBe(zoom);
      expect(t.x).toBeCloseTo(Math.max(Math.min(w / 2 - x * zoom, 0), w - w * zoom));
      expect(t.y).toBeCloseTo(Math.max(Math.min(visible / 2 - y * zoom, 0), visible - h * zoom));
    }
  });

  it('at the turn zoom with wide side panels the board still fits upright and stays centred that way', () => {
    const cam = new Camera(VIEW);
    cam.setSafeArea({ top: 0, right: 150, bottom: 0, left: 150 });
    cam.lookAt(500, 450, ZOOM);
    const t = settled(cam).transform();
    expect(t.scale).toBeCloseTo(0.5 * ZOOM);
    // 500 × 0.8 = 400 of 500 px: centred upright whatever the look's height.
    expect(t.y).toBeCloseTo((500 - 500 * t.scale) / 2);
    // Across it is wider than the 300 px between the panels: it covers them.
    expect(t.x).toBeLessThanOrEqual(150);
    expect(t.x + 600 * t.scale).toBeGreaterThanOrEqual(450);
  });

  it('the overview fits the whole board into what the chrome leaves, centred there', () => {
    const cam = new Camera(VIEW);
    cam.setSafeArea({ top: 60, right: 0, bottom: 140, left: 0 });
    const t = settled(cam).transform();
    // 300 of 500 px left: the board shrinks to 0.6 and sits between 60 and 360.
    expect(t.scale).toBeCloseTo(0.6);
    expect(t.x).toBeCloseTo((600 - 360) / 2);
    expect(t.y).toBeCloseTo(60);
    expect(t.y + 500 * t.scale).toBeCloseTo(360);
  });

  it('a zoomed look is centred in the safe area and the board covers it', () => {
    const cam = new Camera(VIEW);
    cam.setSafeArea({ top: 50, right: 100, bottom: 50, left: 0 });
    cam.lookAt(300, 250, ZOOM * 2);
    const t = settled(cam).transform();
    // The look lands in the middle of [0, 500] × [50, 450].
    expect(300 * t.scale + t.x).toBeCloseTo(250);
    expect(250 * t.scale + t.y).toBeCloseTo(250);
    // Covering the safe area: no water past the board's edges inside it.
    expect(t.x).toBeLessThanOrEqual(0);
    expect(t.x + 600 * t.scale).toBeGreaterThanOrEqual(500);
    expect(t.y).toBeLessThanOrEqual(50);
    expect(t.y + 500 * t.scale).toBeGreaterThanOrEqual(450);
  });

  it('a look at the board edge slides the board under the chrome, not past its own edge', () => {
    const cam = new Camera(VIEW);
    cam.setSafeArea({ top: 80, right: 0, bottom: 0, left: 0 });
    cam.lookAt(300, 0, ZOOM * 2);
    const t = settled(cam).transform();
    expect(t.y).toBeCloseTo(80);
  });

  it('eases to a new safe area and then settles', () => {
    const cam = settled(new Camera(VIEW));
    cam.setSafeArea({ top: 0, right: 0, bottom: 200, left: 0 });
    expect(cam.step(16)).toBe(true);
    let t = 0;
    while (cam.step(16) && t < 5000) t += 16;
    expect(cam.moving()).toBe(false);
    expect(cam.transform().scale).toBeCloseTo(0.6);
  });

  it('opposite sides keep at least 15 % of the canvas', () => {
    const cam = new Camera(VIEW);
    cam.setSafeArea({ top: 400, right: 0, bottom: 400, left: 0 });
    const { top, bottom } = cam.safeArea;
    expect(top + bottom).toBeCloseTo(500 * 0.85);
  });
});
