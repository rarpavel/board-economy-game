import { describe, expect, it } from 'vitest';
import { Camera } from './camera.ts';
import { ZOOM } from './timing.ts';

const VIEW = { width: 360, height: 640 };
const SAFE = { top: 120, right: 0, bottom: 100, left: 0 };

/** A board zoomed by hand, and the world y of a cell 20 px under the HUD. */
function zoomedNearTop(): { cam: Camera; cellY: number } {
  const cam = new Camera(VIEW);
  cam.setSafeArea(SAFE);
  cam.lookAt(180, 300, ZOOM);
  cam.snap();
  const t = cam.transform();
  return { cam, cellY: (SAFE.top + 20 - t.y) / t.scale };
}

const onScreenY = (cam: Camera, y: number): number => {
  const t = cam.transform();
  return t.y + y * t.scale;
};

describe('a card that changes its height while its cell is picked (З415, issue 341)', () => {
  for (const steps of [
    [200, 240],
    [240, 243, 246],
    [260, 200, 240],
  ]) {
    it(`the cell stays clear of the HUD through ${steps.join(', ')} px`, () => {
      const { cam, cellY } = zoomedNearTop();
      for (const px of steps) {
        cam.setInset(px, { x: 180, y: cellY });
        cam.snap();
        expect(onScreenY(cam, cellY)).toBeGreaterThanOrEqual(SAFE.top - 0.5);
      }
    });
  }

  it('closing it still gives back the hand-set view', () => {
    const { cam, cellY } = zoomedNearTop();
    const start = cam.transform();
    cam.setInset(200, { x: 180, y: cellY });
    cam.setInset(240, { x: 180, y: cellY });
    cam.setInset(0);
    cam.snap();
    expect(cam.transform().y).toBeCloseTo(start.y, 6);
  });
});
