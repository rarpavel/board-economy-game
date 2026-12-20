import { describe, expect, it } from 'vitest';
import { Camera } from './camera.ts';
import { ZOOM } from './timing.ts';

describe('camera at a new board size (island plan I-R1)', () => {
  it('keeps the look at the same place of the board and the same zoom', () => {
    const cam = new Camera({ width: 600, height: 390 });
    cam.lookAt(300, 195, ZOOM);
    cam.snap();
    cam.resize({ width: 600, height: 500 });
    expect(cam.aim.x).toBe(300);
    expect(cam.aim.y).toBeCloseTo(250);
    expect(cam.aim.zoom).toBe(ZOOM);
    expect(cam.look.y).toBeCloseTo(250);
    expect(cam.moving()).toBe(false);
  });

  it('the overview stays the whole new board', () => {
    const cam = new Camera({ width: 600, height: 500 });
    cam.snap();
    cam.resize({ width: 600, height: 390 });
    cam.overview();
    cam.snap();
    expect(cam.transform()).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it('the card inset keeps its share of the height', () => {
    const cam = new Camera({ width: 600, height: 500 });
    cam.setInset(100);
    cam.resize({ width: 600, height: 390 });
    expect(cam.inset).toBeCloseTo(78);
  });
});
