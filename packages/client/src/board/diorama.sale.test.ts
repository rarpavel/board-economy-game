/** Island plan I-M3: a sale changes only the height, like a build backwards (audit 3 H1). */
import { describe, expect, it } from 'vitest';
import { GROW_FROM_Y, SQUAT_SCALE_Y } from '../motion/timing.ts';
import { saleFrame } from './diorama.ts';

describe('saleFrame', () => {
  it('the old stage sinks to GROW_FROM_Y, then the lower one rises to its height', () => {
    expect(saleFrame(2, 1, 0)).toEqual({ level: 2, scaleY: 1, star: 0 });
    expect(saleFrame(2, 1, 0.499).scaleY).toBeCloseTo(GROW_FROM_Y, 1);
    expect(saleFrame(2, 1, 0.5)).toEqual({ level: 1, scaleY: SQUAT_SCALE_Y, star: 0 });
    expect(saleFrame(2, 1, 1)).toEqual({ level: 1, scaleY: 1, star: 0 });
  });

  it('never grows past its height and keeps the order of stages', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const f = saleFrame(3, 2, t);
      expect(f.scaleY).toBeLessThanOrEqual(1);
      expect(f.scaleY).toBeGreaterThanOrEqual(GROW_FROM_Y);
      expect(f.level).toBe(t < 0.5 ? 3 : 2);
    }
  });

  it('a third stage`s star shrinks away with it', () => {
    expect(saleFrame(3, 2, 0).star).toBe(1);
    expect(saleFrame(3, 2, 0.25).star).toBeCloseTo(0.5);
    expect(saleFrame(3, 2, 0.6).star).toBe(0);
    expect(saleFrame(2, 1, 0.1).star).toBe(0);
  });
});
