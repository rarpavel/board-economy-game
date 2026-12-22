/** Round 5 u4 L4: the match clock on screen never steps back after a long think (К8 counts 12 s of it). */
import { describe, expect, it } from 'vitest';
import { CLOCK_RUN_ON_MS, shownClock } from './ClockBar.tsx';

const LIMIT = 40 * 60_000;

describe('shownClock', () => {
  it('runs on from the last value, at most 12 s', () => {
    expect(shownClock(60_000, 5_000, LIMIT, null)).toBe(65_000);
    expect(shownClock(60_000, 47_000, LIMIT, null)).toBe(60_000 + CLOCK_RUN_ON_MS);
    expect(shownClock(60_000, -10, LIMIT, null)).toBe(60_000);
  });

  it('a lower new value holds the shown one instead of stepping back', () => {
    // 11:48 was shown after a long think; the room counted only 11:40.
    const before = shownClock(696_000, 12_000, LIMIT, null);
    expect(before).toBe(708_000);
    const after = shownClock(700_000, 0, LIMIT, before);
    expect(after).toBe(708_000);
    // …and moves on once the room's value passes it.
    expect(shownClock(700_000, 9_000, LIMIT, after)).toBe(709_000);
  });

  it('holds at most 12 s over the room (a stale value from another match does not)', () => {
    expect(shownClock(0, 0, LIMIT, 1_200_000)).toBe(CLOCK_RUN_ON_MS);
  });

  it('never passes the limit', () => {
    expect(shownClock(LIMIT - 1_000, 30_000, LIMIT, null)).toBe(LIMIT);
  });
});
