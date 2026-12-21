import { describe, expect, it } from 'vitest';
import { Camera } from './camera.ts';

describe('Camera content (UI redesign M1)', () => {
  it('a tall canvas with the island in its middle keeps scale 1 when the island fits between the bands', () => {
    const cam = new Camera({ width: 600, height: 1300 });
    cam.setContent({ width: 600, height: 420 });
    cam.setSafeArea({ top: 250, right: 0, bottom: 330, left: 0 });
    cam.snap();
    const t = cam.transform();
    expect(t.scale).toBeCloseTo(1, 5);
    // The canvas centre (the island's) lands in the middle of the visible part.
    expect(t.y + 650 * t.scale).toBeCloseTo((250 + (1300 - 330)) / 2, 5);
  });

  it('without content the whole view is fitted, as before', () => {
    const cam = new Camera({ width: 600, height: 1300 });
    cam.setSafeArea({ top: 250, right: 0, bottom: 330, left: 0 });
    cam.snap();
    expect(cam.transform().scale).toBeCloseTo((1300 - 580) / 1300, 5);
  });
});
