import { describe, expect, it } from 'vitest';
import { FILL_MIN_RESOLUTION, fillHeight } from './BoardCanvas.tsx';
import { fittedResolution } from './pixiApp.ts';

describe('the full-screen board slot of redesign M1', () => {
  it('backs a 360×560 phone at DPR 1 with the screen’s own pixels, not 600 wide', () => {
    const h = fillHeight(360, 560);
    const r = fittedResolution(360 / 600, 1, false, 600, h, FILL_MIN_RESOLUTION);
    expect(r).toBe(0.6);
    expect(Math.round(600 * r)).toBe(360);
  });

  it('stays sharp at DPR 3 within the pixel budget', () => {
    const h = fillHeight(390, 844);
    const r = fittedResolution(390 / 600, 3, false, 600, h, FILL_MIN_RESOLUTION);
    expect(r).toBeCloseTo(1.3, 2);
  });

  it('the other layouts keep the floor of 1', () => {
    expect(fittedResolution(0.55, 1, false, 600, 500)).toBe(1);
  });
});
