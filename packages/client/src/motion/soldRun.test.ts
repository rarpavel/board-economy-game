/** Re-audit r6 i3 L1: a run of level sales plays at half the slot, the first one at the full slot. */
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../events/eventQueue.ts';
import { durationMs } from './durations.ts';
import { TIMING } from './timing.ts';

const sold = (cell: number, level: number): GameEvent =>
  ({ type: 'UPGRADE_SOLD', payload: { seat: 0, cell, level } }) as GameEvent;

describe('a run of UPGRADE_SOLD', () => {
  it('the first sale keeps the build slot, the following ones take half of it', () => {
    for (const mode of ['normal', 'fast', 'reduced', 'none'] as const) {
      expect(durationMs(sold(3, 2), mode, null)).toBe(TIMING[mode].build);
      expect(durationMs(sold(3, 1), mode, sold(3, 2))).toBe(Math.round(TIMING[mode].build / 2));
    }
  });

  it('nine levels end in under 3.5 s at normal speed', () => {
    let prev: GameEvent | null = null;
    let total = 0;
    for (let k = 0; k < 9; k++) {
      const e = sold(k, 0);
      total += durationMs(e, 'normal', prev);
      prev = e;
    }
    expect(total).toBeLessThan(3_500);
  });
});
