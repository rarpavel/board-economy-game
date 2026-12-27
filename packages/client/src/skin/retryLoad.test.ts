/** Network audit r6 M1: a skin pack that failed to load is asked for again once the network is back. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retrySkinLoad, SKIN_RETRY_MS, type RetryHost } from './retryLoad.ts';

function host(onLine: boolean): RetryHost & { online(): void; set(v: boolean): void } {
  const target = new EventTarget();
  const nav = { onLine };
  return {
    navigator: nav,
    addEventListener: (t, cb) => target.addEventListener(t, cb),
    removeEventListener: (t, cb) => target.removeEventListener(t, cb),
    setTimeout: (cb, ms) => setTimeout(cb, ms) as unknown as number,
    clearTimeout: (id) => clearTimeout(id),
    online: () => target.dispatchEvent(new Event('online')),
    set: (v) => {
      nav.onLine = v;
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('retrySkinLoad (network audit r6 M1)', () => {
  it('online: tries again after the pause, once', () => {
    const again = vi.fn();
    retrySkinLoad(0, again, host(true));
    vi.advanceTimersByTime((SKIN_RETRY_MS[0] ?? 0) - 1);
    expect(again).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(again).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(120_000);
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('offline: waits past the pause until the browser is back online', () => {
    const again = vi.fn();
    const h = host(false);
    retrySkinLoad(0, again, h);
    vi.advanceTimersByTime(60_000);
    expect(again).not.toHaveBeenCalled();
    h.set(true);
    h.online();
    expect(again).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('cancelled (the screen went): never tries again', () => {
    const again = vi.fn();
    const h = host(true);
    const cancel = retrySkinLoad(1, again, h);
    cancel();
    h.online();
    vi.advanceTimersByTime(120_000);
    expect(again).not.toHaveBeenCalled();
  });

  it('after the last retry: no more', () => {
    const again = vi.fn();
    const h = host(true);
    retrySkinLoad(SKIN_RETRY_MS.length, again, h);
    h.online();
    vi.advanceTimersByTime(120_000);
    expect(again).not.toHaveBeenCalled();
  });
});
