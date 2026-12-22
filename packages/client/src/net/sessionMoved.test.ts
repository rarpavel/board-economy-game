// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MOVED_KEY,
  MOVED_POLL_MS,
  readSessionMoved,
  sessionGone,
  takeSessionMoved,
  watchTransfer,
} from './sessionMoved.ts';

const status =
  (code: number): typeof fetch =>
  () =>
    Promise.resolve(new Response('{}', { status: code }));

afterEach(() => vi.useRealTimers());

describe('sessionGone (scenario audit group 3 H4)', () => {
  it('is true only for 401', async () => {
    expect(await sessionGone('http://x', 't', status(401))).toBe(true);
    expect(await sessionGone('http://x', 't', status(200))).toBe(false);
    expect(await sessionGone('http://x', 't', status(503))).toBe(false);
    expect(await sessionGone('http://x', 't', () => Promise.reject(new Error('offline')))).toBe(
      false,
    );
  });
});

describe('watchTransfer', () => {
  it('tells once when the code was claimed elsewhere, then stops asking', async () => {
    vi.useFakeTimers();
    let answer = 200;
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('{}', { status: answer })),
    );
    const onMoved = vi.fn();
    watchTransfer({
      endpoint: 'http://x',
      token: 't',
      expiresAt: Date.now() + 600_000,
      onMoved,
      fetchFn,
    });
    await vi.advanceTimersByTimeAsync(MOVED_POLL_MS);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(onMoved).not.toHaveBeenCalled();
    answer = 401;
    await vi.advanceTimersByTimeAsync(MOVED_POLL_MS);
    expect(onMoved).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MOVED_POLL_MS * 3);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('after the code expires it asks once more, then stops', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 200 })));
    watchTransfer({
      endpoint: 'http://x',
      token: 'a',
      expiresAt: Date.now() + 1,
      onMoved: vi.fn(),
      fetchFn,
    });
    await vi.advanceTimersByTimeAsync(MOVED_POLL_MS * 4);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('a code claimed while the page slept past its expiry still tells on return', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 401 })));
    const onMoved = vi.fn();
    let t = 0;
    watchTransfer({
      endpoint: 'http://x',
      token: 'a',
      expiresAt: 1_000,
      onMoved,
      fetchFn,
      now: () => t,
    });
    t = 20 * 60_000;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(onMoved).toHaveBeenCalledTimes(1);
  });

  it('a 401 on a token this device no longer holds is not a move', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 401 })));
    const onMoved = vi.fn();
    watchTransfer({
      endpoint: 'http://x',
      token: 'old',
      expiresAt: Date.now() + 600_000,
      onMoved,
      fetchFn,
      currentToken: () => Promise.resolve('new'),
    });
    await vi.advanceTimersByTimeAsync(MOVED_POLL_MS * 3);
    expect(onMoved).not.toHaveBeenCalled();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('a new code replaces the old watch', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 401 })));
    const first = vi.fn();
    const second = vi.fn();
    watchTransfer({
      endpoint: 'http://x',
      token: 'b',
      expiresAt: Date.now() + 600_000,
      onMoved: first,
      fetchFn,
    });
    watchTransfer({
      endpoint: 'http://x',
      token: 'c',
      expiresAt: Date.now() + 600_000,
      onMoved: second,
      fetchFn,
    });
    await vi.advanceTimersByTimeAsync(MOVED_POLL_MS);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('asks at once when the page shows again', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 401 })));
    const onMoved = vi.fn();
    watchTransfer({
      endpoint: 'http://x',
      token: 't',
      expiresAt: Date.now() + 600_000,
      onMoved,
      fetchFn,
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(onMoved).toHaveBeenCalledTimes(1);
  });
});

describe('the note across the reload', () => {
  it('is read, then taken once', () => {
    sessionStorage.setItem(MOVED_KEY, '1');
    expect(readSessionMoved(sessionStorage)).toBe(true);
    expect(takeSessionMoved(sessionStorage)).toBe(true);
    expect(readSessionMoved(sessionStorage)).toBe(false);
    expect(takeSessionMoved(sessionStorage)).toBe(false);
  });
});
