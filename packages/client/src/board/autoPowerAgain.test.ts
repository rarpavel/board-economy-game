/** Spec §25 З711: a match's board looks at its frames again and again, not only in the first seconds. */
import { afterEach, describe, expect, it } from 'vitest';
import {
  AUTO_POWER_REST_MS,
  AUTO_POWER_ROW_MS,
  AUTO_POWER_WARMUP_MS,
  AUTO_POWER_WINDOW_MS,
  FrameWatch,
  powerStep,
  resetPowerStep,
  type PowerWindow,
} from './autoPower.ts';

const SMOOTH = 16;
const SLOW = 40;
afterEach(() => resetPowerStep());

function feed(watch: FrameWatch, gap: number, ms: number): void {
  for (let t = 0; t < ms; t += gap) watch.frame(gap);
}

/** A watch whose first window kept up. */
function kept(seen: PowerWindow[] = []): FrameWatch {
  const watch = new FrameWatch({ capAware: true, again: true, onWindow: (w) => seen.push(w) });
  feed(watch, SMOOTH, AUTO_POWER_WARMUP_MS + AUTO_POWER_WINDOW_MS + SMOOTH);
  return watch;
}

describe('a match that turns slow later (З711)', () => {
  it('steps down once two windows in a row after the rest are slow', () => {
    const seen: PowerWindow[] = [];
    const watch = kept(seen);
    expect(watch.watching).toBe(true);
    feed(watch, SMOOTH, AUTO_POWER_REST_MS);
    feed(watch, SLOW, AUTO_POWER_WINDOW_MS + SLOW);
    expect(powerStep()).toBe(0);
    feed(watch, SLOW, AUTO_POWER_WINDOW_MS + SLOW);
    expect(powerStep()).toBe(1);
    expect(seen.map((w) => w.step)).toEqual([0, 1]);
  });

  it('one busy window is chance: no step, and it rests again', () => {
    const seen: PowerWindow[] = [];
    const watch = kept(seen);
    for (let round = 0; round < 5; round++) {
      feed(watch, SMOOTH, AUTO_POWER_REST_MS);
      feed(watch, SLOW, AUTO_POWER_WINDOW_MS);
      feed(watch, SMOOTH, AUTO_POWER_WINDOW_MS + SMOOTH);
    }
    expect(powerStep()).toBe(0);
    expect(watch.watching).toBe(true);
    // Analytics hears of the first window only, not of every one that keeps up.
    expect(seen).toHaveLength(1);
  });

  it('frames of the rest are not judged', () => {
    const watch = kept();
    feed(watch, SLOW, AUTO_POWER_REST_MS - SLOW);
    feed(watch, SMOOTH, 3 * AUTO_POWER_WINDOW_MS);
    expect(powerStep()).toBe(0);
  });

  it.each([48, 50, 40])('a display that drops to an even %i Hz is not a slow phone', (hz) => {
    const watch = kept();
    feed(watch, SMOOTH, AUTO_POWER_REST_MS);
    for (let k = 0; k < 60 * hz; k++) watch.frame(1000 / hz + (k % 2 === 0 ? 0.3 : -0.3));
    expect(powerStep()).toBe(0);
  });

  it('uneven frames of the same average still step down', () => {
    const watch = kept();
    feed(watch, SMOOTH, AUTO_POWER_REST_MS);
    for (let k = 0; k < 600; k++) watch.frame(k % 3 === 0 ? 33.4 : 16.7);
    expect(powerStep()).toBe(1);
  });

  it('two slow windows with a long pause between them are not in a row', () => {
    const watch = kept();
    feed(watch, SMOOTH, AUTO_POWER_REST_MS);
    const slowWindow = (from: number): void => {
      for (let t = 0; t < AUTO_POWER_WINDOW_MS; t += SLOW) watch.frame(SLOW, from + t);
    };
    slowWindow(0);
    slowWindow(AUTO_POWER_WINDOW_MS + 2 * AUTO_POWER_ROW_MS);
    expect(powerStep()).toBe(0);
    slowWindow(2 * AUTO_POWER_WINDOW_MS + 2 * AUTO_POWER_ROW_MS);
    expect(powerStep()).toBe(1);
  });
});
