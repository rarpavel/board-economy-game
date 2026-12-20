import { describe, expect, it } from 'vitest';
import { TAP_BOUNCE_MS, TAP_BOUNCE_PX, tapBounceLift } from './boardView.ts';

describe('tap bounce (island audit M6)', () => {
  it('hops up to its height at mid-time and lands at 0', () => {
    expect(tapBounceLift(0)).toBe(0);
    expect(tapBounceLift(TAP_BOUNCE_MS / 2)).toBeCloseTo(-TAP_BOUNCE_PX);
    expect(tapBounceLift(TAP_BOUNCE_MS)).toBe(0);
    expect(tapBounceLift(TAP_BOUNCE_MS * 4)).toBe(0);
    expect(tapBounceLift(-5)).toBe(0);
  });

  it('stays a small hop: 2–3 screen px', () => {
    expect(TAP_BOUNCE_PX).toBeGreaterThanOrEqual(2);
    expect(TAP_BOUNCE_PX).toBeLessThanOrEqual(3);
  });
});
