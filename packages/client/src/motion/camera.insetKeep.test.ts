import { describe, expect, it } from 'vitest';
import { Camera } from './camera.ts';
import { ZOOM } from './timing.ts';

/** A phone's canvas: the HUD covers its top 120 px, the dock its bottom 100 px (safe area, I-R3). */
const VIEW = { width: 360, height: 640 };
const SAFE = { top: 120, right: 0, bottom: 100, left: 0 };

function onScreenY(cam: Camera, y: number): number {
  const t = cam.transform();
  return t.y + y * t.scale;
}

/** A board zoomed by hand with a cell just under the HUD: the look the player left, settled. */
function zoomedNearTop(): { cam: Camera; cellY: number } {
  const cam = new Camera(VIEW);
  cam.setSafeArea(SAFE);
  cam.lookAt(180, 300, ZOOM);
  cam.snap();
  // The world point that sits 20 px under the HUD now.
  const t = cam.transform();
  const cellY = (SAFE.top + 20 - t.y) / t.scale;
  return { cam, cellY };
}

describe('camera inset keeps a picked cell clear of the HUD (postponed Low E03, З415)', () => {
  it('without a kept point the card slides a cell near the top under the HUD (the old behaviour)', () => {
    const { cam, cellY } = zoomedNearTop();
    cam.setInset(240);
    cam.snap();
    expect(onScreenY(cam, cellY)).toBeLessThan(SAFE.top);
  });

  it('the picked cell stays at or below the top of the visible part when its card comes', () => {
    const { cam, cellY } = zoomedNearTop();
    cam.setInset(240, { x: 180, y: cellY });
    cam.snap();
    const y = onScreenY(cam, cellY);
    expect(y).toBeGreaterThanOrEqual(SAFE.top - 0.5);
    expect(y).toBeLessThanOrEqual(SAFE.top + 20 + 0.5);
  });

  it('a cell lower down still slides up with the board as before', () => {
    const { cam } = zoomedNearTop();
    const t = cam.transform();
    const lowY = (VIEW.height - SAFE.bottom - 40 - t.y) / t.scale;
    const plain = new Camera(VIEW);
    plain.setSafeArea(SAFE);
    plain.lookAt(180, 300, ZOOM);
    plain.snap();
    plain.setInset(240);
    plain.snap();
    cam.setInset(240, { x: 180, y: lowY });
    cam.snap();
    expect(cam.transform()).toEqual(plain.transform());
  });

  it('the overview does not move', () => {
    const cam = new Camera(VIEW);
    cam.setSafeArea(SAFE);
    cam.overview();
    cam.snap();
    const before = cam.transform();
    cam.setInset(240, { x: 180, y: 130 });
    cam.snap();
    expect(cam.transform()).toEqual(before);
  });

  it('closing the card gives back the hand-set view', () => {
    const { cam, cellY } = zoomedNearTop();
    const start = cam.transform();
    cam.setInset(240, { x: 180, y: cellY });
    cam.snap();
    cam.setInset(0);
    cam.snap();
    expect(cam.transform()).toEqual(start);
  });
});
