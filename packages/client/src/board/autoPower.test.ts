// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AUTO_POWER_WARMUP_MS,
  AUTO_POWER_WINDOW_MS,
  FrameWatch,
  onPowerStep,
  p95,
  powerStep,
  resetPowerStep,
} from './autoPower.ts';
import { LifeClock } from './life.ts';

/** Feeds `ms` of frames, `gap` ms each. */
function feed(watch: FrameWatch, gap: number, ms: number): void {
  for (let t = 0; t < ms; t += gap) watch.frame(gap);
}

/** A window of 60 fps frames where `slowShare` of them take `slow` ms. */
function mixed(watch: FrameWatch, slow: number, slowShare: number): void {
  const every = Math.round(1 / slowShare);
  for (let k = 0, t = 0; t < AUTO_POWER_WINDOW_MS + 100; k++) {
    const gap = k % every === 0 ? slow : 16.7;
    watch.frame(gap);
    t += gap;
  }
}

afterEach(() => {
  resetPowerStep();
  vi.useRealTimers();
});

describe('auto power (#79 decision 3, re-audit r2 H19)', () => {
  it('p95 is the nearest-rank 95th percentile', () => {
    expect(p95([])).toBe(0);
    expect(p95([5])).toBe(5);
    const hundred = Array.from({ length: 100 }, (_, k) => k + 1);
    expect(p95(hundred)).toBe(95);
    expect(p95([...hundred].reverse())).toBe(95);
  });

  it('a device that keeps up stays at full power and stops watching after one window', () => {
    const watch = new FrameWatch();
    const steps: number[] = [];
    onPowerStep((s) => steps.push(s));
    feed(watch, 16.7, AUTO_POWER_WARMUP_MS + AUTO_POWER_WINDOW_MS + 50);
    expect(watch.watching).toBe(false);
    expect(powerStep()).toBe(0);
    // A few long frames (a GC, a layout) do not move the p95.
    const other = new FrameWatch();
    feed(other, 16.7, AUTO_POWER_WARMUP_MS);
    mixed(other, 60, 0.03);
    expect(powerStep()).toBe(0);
    expect(steps).toEqual([]);
  });

  it('a slow window steps down to economy, a second one to no life, then the watch ends', () => {
    const watch = new FrameWatch();
    const steps: number[] = [];
    onPowerStep((s) => steps.push(s));
    feed(watch, 33, AUTO_POWER_WARMUP_MS);
    expect(powerStep()).toBe(0);
    feed(watch, 33, AUTO_POWER_WINDOW_MS + 40);
    expect(steps).toEqual([1]);
    expect(watch.watching).toBe(true);
    // A new warm-up after the step (the board caches the island again at the lower resolution).
    feed(watch, 33, AUTO_POWER_WARMUP_MS + AUTO_POWER_WINDOW_MS + 70);
    expect(steps).toEqual([1, 2]);
    expect(powerStep()).toBe(2);
    expect(watch.watching).toBe(false);
    // The step holds for the session: a new match's board starts there and does not watch.
    expect(new FrameWatch().watching).toBe(false);
  });

  it('one slow frame in ten is enough; pauses of a second or more are not frames', () => {
    const watch = new FrameWatch();
    feed(watch, 16.7, AUTO_POWER_WARMUP_MS);
    for (let k = 0; k < 400; k++) watch.frame(5000);
    expect(powerStep()).toBe(0);
    mixed(watch, 45, 0.1);
    expect(powerStep()).toBe(1);
  });

  it('the life clock reports the gap between animation frames, never across a pause', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const gaps: number[] = [];
    const clock = new LifeClock(vi.fn(), (gap) => gaps.push(gap));
    clock.set(true, false);
    vi.advanceTimersByTime(500);
    expect(gaps.length).toBeGreaterThanOrEqual(28);
    for (const g of gaps) expect(g).toBeLessThan(20);
    clock.set(false, false);
    gaps.length = 0;
    vi.advanceTimersByTime(3000);
    clock.set(true, false);
    vi.advanceTimersByTime(100);
    expect(gaps.length).toBeGreaterThan(0);
    for (const g of gaps) expect(g).toBeLessThan(20);
    clock.destroy();
  });

  it('a frame whose report switches life off steps nothing more', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const ticks: number[] = [];
    let off = false;
    const clock: LifeClock = new LifeClock(
      (dt) => ticks.push(dt),
      () => {
        if (off) clock.set(false, false);
      },
    );
    clock.set(true, false);
    vi.advanceTimersByTime(200);
    const before = ticks.length;
    expect(before).toBeGreaterThan(0);
    off = true;
    vi.advanceTimersByTime(200);
    expect(ticks.length).toBe(before);
    expect(clock.running).toBe(false);
    clock.destroy();
  });
});
