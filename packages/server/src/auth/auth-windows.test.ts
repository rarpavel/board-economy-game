/**
 * Better Auth's own limits count in fixed windows: a steady trickle from one address (a carrier, a dorm, the nightly
 * e2e run) is not a flood. Its memory storage restarted a count only after a pause as long as the window.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fixedWindows } from './auth.ts';

const RULE = { window: 10, max: 100 };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('auth route limits', () => {
  it('a request a second from one address is never refused', async () => {
    const store = fixedWindows();
    for (let i = 0; i < 300; i++) {
      expect(await store.consume('ip|/get-session', RULE)).toEqual({
        allowed: true,
        retryAfter: null,
      });
      vi.advanceTimersByTime(1_000);
    }
  });

  it('a burst past the limit is refused until its window ends; another address is not', async () => {
    const store = fixedWindows();
    for (let i = 0; i < RULE.max; i++) {
      expect((await store.consume('a', RULE)).allowed).toBe(true);
    }
    vi.advanceTimersByTime(4_000);
    expect(await store.consume('a', RULE)).toEqual({ allowed: false, retryAfter: 6 });
    expect((await store.consume('b', RULE)).allowed).toBe(true);
    vi.advanceTimersByTime(6_000);
    expect((await store.consume('a', RULE)).allowed).toBe(true);
  });

  it('made-up paths do not pile up: ended windows go, and live ones are capped', async () => {
    const store = fixedWindows(500);
    for (let i = 0; i < 3_000; i++) await store.consume(`ip|/random-${i}`, RULE);
    expect(store.size()).toBeLessThanOrEqual(500);
    vi.advanceTimersByTime(10_000);
    for (let i = 0; i < 1_000; i++) await store.consume('ip|/get-session', RULE);
    expect(store.size()).toBe(1);
  });
});
