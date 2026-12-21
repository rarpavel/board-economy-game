import { describe, expect, it } from 'vitest';
import { controlsBand } from './useMatchFrame.ts';

describe('controlsBand (round 2 plan C4)', () => {
  it('keeps the island above the zoom row, with a gap', () => {
    expect(controlsBand({ bottom: 884 }, { top: 824, height: 52 })).toBe(68);
  });
  it('is 0 without the zoom row or while it has no size', () => {
    expect(controlsBand({ bottom: 884 }, null)).toBe(0);
    expect(controlsBand({ bottom: 884 }, { top: 0, height: 0 })).toBe(0);
  });
});
