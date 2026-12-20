import { describe, expect, it } from 'vitest';
import {
  boardResolution,
  canvasAntialias,
  GROUND_CACHE_MAX_SIDE,
  groundCacheResolution,
  isLowPowerDevice,
} from './pixiApp.ts';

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

describe('board GPU memory (island audit H1)', () => {
  it('canvas MSAA only below resolution 2', () => {
    expect(canvasAntialias(1)).toBe(true);
    expect(canvasAntialias(1.5)).toBe(true);
    expect(canvasAntialias(2)).toBe(false);
  });

  it('island cache is sharper than the canvas, capped at 4 and at the longest side', () => {
    expect(groundCacheResolution(1, 1.5, 600, 390)).toBe(1.5);
    expect(groundCacheResolution(2, 1.5, 600, 500)).toBe(3);
    expect(groundCacheResolution(2, 1.5, 1200, 780) * 1200).toBe(GROUND_CACHE_MAX_SIDE);
    expect(groundCacheResolution(4, 2, 100, 100)).toBe(4);
  });
});
