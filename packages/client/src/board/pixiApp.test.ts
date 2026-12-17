import { describe, expect, it } from 'vitest';
import { boardResolution, isLowPowerDevice } from './pixiApp.ts';

describe('board resolution (#79 decision 3)', () => {
  it('caps DPR at 2, and at 1.5 in low power', () => {
    expect(boardResolution(3, false)).toBe(2);
    expect(boardResolution(3, true)).toBe(1.5);
    expect(boardResolution(1, true)).toBe(1);
    expect(boardResolution(0.5, false)).toBe(1);
  });

  it('low power only when the browser reports ≤ 4 cores and ≤ 2 GB', () => {
    expect(isLowPowerDevice({ hardwareConcurrency: 4, deviceMemory: 2 })).toBe(true);
    expect(isLowPowerDevice({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe(false);
    expect(isLowPowerDevice({ hardwareConcurrency: 4 })).toBe(false);
  });
});
