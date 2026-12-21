/** Re-audit r3 i4 M2: a browser's frame cap is not a slow device; each decided window is reported. */
import { afterEach, describe, expect, it } from 'vitest';
import {
  AUTO_POWER_WARMUP_MS,
  AUTO_POWER_WINDOW_MS,
  cappedWindow,
  FrameWatch,
  median,
  onPowerWindow,
  powerProps,
  powerStep,
  resetPowerStep,
  type PowerWindow,
} from './autoPower.ts';

afterEach(() => resetPowerStep());

function feed(watch: FrameWatch, gap: (k: number) => number, ms: number): void {
  for (let t = 0, k = 0; t < ms; k++) {
    const g = gap(k);
    watch.frame(g);
    t += g;
  }
}

describe('a capped browser (re-audit r3 i4 M2)', () => {
  it('even 33 ms gaps are a cap: no step, the watch ends, the window is reported', () => {
    const seen: PowerWindow[] = [];
    const watch = new FrameWatch({ capAware: true, onWindow: (w) => seen.push(w) });
    feed(
      watch,
      (k) => (k % 10 === 0 ? 34.5 : 33.3),
      AUTO_POWER_WARMUP_MS + AUTO_POWER_WINDOW_MS + 40,
    );
    expect(powerStep()).toBe(0);
    expect(watch.watching).toBe(false);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ step: 0, capped: true, medianMs: 33 });
  });

  it('a device too slow under the cap still steps down', () => {
    const seen: PowerWindow[] = [];
    const watch = new FrameWatch({ capAware: true, onWindow: (w) => seen.push(w) });
    // Mostly 16.7 ms, every fifth frame 60 ms: uneven, so not a cap.
    feed(watch, (k) => (k % 5 === 0 ? 60 : 16.7), AUTO_POWER_WARMUP_MS + AUTO_POWER_WINDOW_MS + 70);
    expect(powerStep()).toBe(1);
    expect(seen[0]).toMatchObject({ step: 1, capped: false });
  });

  it('even gaps slower than a 30 fps cap still step down', () => {
    const seen: PowerWindow[] = [];
    const watch = new FrameWatch({ capAware: true, onWindow: (w) => seen.push(w) });
    feed(watch, () => 50, AUTO_POWER_WARMUP_MS + AUTO_POWER_WINDOW_MS + 100);
    expect(powerStep()).toBe(1);
    expect(seen[0]).toMatchObject({ step: 1, capped: false, medianMs: 50 });
  });

  it('a board without capAware keeps the plain p95 rule', () => {
    const watch = new FrameWatch();
    feed(watch, () => 33, AUTO_POWER_WARMUP_MS + AUTO_POWER_WINDOW_MS + 40);
    expect(powerStep()).toBe(1);
  });

  it('a window that keeps up is reported once', () => {
    const seen: PowerWindow[] = [];
    const off = onPowerWindow((w) => seen.push(w));
    const watch = new FrameWatch({ capAware: true, onWindow: (w) => seen.push(w) });
    feed(watch, () => 16.7, AUTO_POWER_WARMUP_MS + AUTO_POWER_WINDOW_MS + 20);
    off();
    expect(seen).toEqual([{ step: 0, medianMs: 17, p95Ms: 17, capped: false }]);
  });
});

describe('helpers', () => {
  it('median and the cap rule', () => {
    expect(median([])).toBe(0);
    expect(median([3, 1, 2])).toBe(2);
    expect(cappedWindow(33, 36)).toBe(true);
    expect(cappedWindow(33, 60)).toBe(false);
    expect(cappedWindow(18, 21)).toBe(false);
    expect(cappedWindow(50, 52)).toBe(false);
  });

  it('analytics props stay within the schema', () => {
    expect(powerProps({ step: 2, medianMs: 4000, p95Ms: -3, capped: false })).toEqual({
      step: 2,
      median_ms: 1000,
      p95_ms: 0,
      capped: false,
    });
  });
});
