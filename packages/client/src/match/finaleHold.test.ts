/**
 * Re-audit r4 i3 M1: the results waited for the queue's events only, and the finale on the winner has no slot, so they
 * covered it 0.36 s in. They now wait for its rings, by the motion mode.
 */
import { describe, expect, it } from 'vitest';
import { finaleMs } from './boardHold.ts';
import { FINALE_RING_MS, FINALE_RINGS, FINALE_STAGGER_MS } from '../motion/timing.ts';

describe('the finale before the results', () => {
  it('plays all its rings in «Звичайні» (about 1.1 s, as in round 3)', () => {
    expect(finaleMs('normal')).toBe(FINALE_STAGGER_MS * (FINALE_RINGS - 1) + FINALE_RING_MS);
    expect(finaleMs('normal')).toBeGreaterThanOrEqual(1_000);
  });
  it('is all of it in «Швидкі» (the board plays every ring), one ring in «Менше руху», nothing in «Без анімацій»', () => {
    expect(finaleMs('fast')).toBe(finaleMs('normal'));
    expect(finaleMs('reduced')).toBe(FINALE_RING_MS);
    expect(finaleMs('reduced')).toBeLessThan(finaleMs('normal'));
    expect(finaleMs('none')).toBe(0);
  });
});
