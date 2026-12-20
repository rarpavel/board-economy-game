import { describe, expect, it } from 'vitest';
import { fittedResolution, LOW_POWER_PIXEL_BUDGET, PIXEL_BUDGET } from './pixiApp.ts';

describe('board canvas resolution from the pixel budget (island plan I-R1)', () => {
  it('a 360 px phone at DPR 3 backs the 328 px board, not a 1200 px one', () => {
    const k = 328 / 600;
    const r = fittedResolution(k, 3, false, 600, 500);
    // DPR capped at 2: 2 × 0.547 ≈ 1.09, below the old floor of 1 × 2.
    expect(r).toBeCloseTo(1.09, 2);
    expect(600 * r).toBeLessThan(700);
  });

  it('never below 1: the canvas keeps at least its own size in backing px', () => {
    expect(fittedResolution(0.55, 1, false, 600, 500)).toBe(1);
  });

  it('a wide desktop board stays sharp up to the budget', () => {
    // 1000 px column at DPR 2 wants 3.33 backing px per canvas px.
    const r = fittedResolution(1000 / 600, 2, false, 600, 390);
    expect(r * r * 600 * 390).toBeLessThanOrEqual(PIXEL_BUDGET * 1.01);
    expect(r).toBeGreaterThan(2);
  });

  it('low power: DPR 1.5 at most and the smaller budget', () => {
    expect(fittedResolution(1, 3, true, 600, 390)).toBe(1.5);
    const r = fittedResolution(3, 2, true, 600, 500);
    expect(r * r * 600 * 500).toBeLessThanOrEqual(LOW_POWER_PIXEL_BUDGET * 1.01);
  });
});
