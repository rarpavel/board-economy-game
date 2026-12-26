// @vitest-environment jsdom
/**
 * Scenario audit r2 group 6 H-1 (spec З110): a session the server confirmed once and then no longer knows starts the
 * device over with a note; a session it never confirmed keeps the old path (a quiet new guest).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onSessionGone, withGuest } from '../net/guest.ts';
import {
  checkSession,
  SEEN_KEY,
  SIGNED_OUT_KEY,
  takeSignedOut,
  watchSession,
} from './sessionCheck.ts';
import { TOKENS } from './endpoint.ts';

const status = (code: number) =>
  vi.fn<typeof fetch>(async () => new Response(null, { status: code }));

afterEach(async () => {
  await TOKENS.clear();
  localStorage.clear();
  sessionStorage.clear();
});

describe('checkSession', () => {
  it('marks a confirmed session as seen and keeps it', async () => {
    await TOKENS.set('t1');
    const reload = vi.fn();
    expect(await checkSession(status(200), reload)).toBe(false);
    expect(localStorage.getItem(SEEN_KEY)).toBe('1');
    expect(await TOKENS.get()).toBe('t1');
    expect(reload).not.toHaveBeenCalled();
  });

  it('a seen session that is gone starts over with the note', async () => {
    await TOKENS.set('t1');
    localStorage.setItem(SEEN_KEY, '1');
    const reload = vi.fn();
    expect(await checkSession(status(401), reload)).toBe(true);
    expect(await TOKENS.get()).toBeNull();
    expect(localStorage.getItem(SEEN_KEY)).toBeNull();
    expect(sessionStorage.getItem(SIGNED_OUT_KEY)).toBe('1');
    expect(reload).toHaveBeenCalledOnce();
    expect(takeSignedOut(sessionStorage)).toBe(true);
    expect(sessionStorage.getItem(SIGNED_OUT_KEY)).toBeNull();
  });

  it('a never-confirmed token that is gone keeps the old path', async () => {
    await TOKENS.set('e2e-token');
    const reload = vi.fn();
    expect(await checkSession(status(401), reload)).toBe(false);
    expect(await TOKENS.get()).toBe('e2e-token');
    expect(reload).not.toHaveBeenCalled();
  });

  it('no server or no token says nothing', async () => {
    const reload = vi.fn();
    expect(await checkSession(status(401), reload)).toBe(false);
    await TOKENS.set('t1');
    localStorage.setItem(SEEN_KEY, '1');
    expect(await checkSession(status(503), reload)).toBe(false);
    expect(
      await checkSession(
        vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('offline'))),
        reload,
      ),
    ).toBe(false);
    expect(await TOKENS.get()).toBe('t1');
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('withGuest after a 401', () => {
  const join401 =
    (seen: string[]) =>
    async (t: string): Promise<string> => {
      seen.push(t);
      if (t === 't1') throw Object.assign(new Error('invalid session'), { code: 401 });
      return t;
    };
  const api = (meMatch: number) =>
    vi.fn<typeof fetch>(async (url) =>
      String(url).includes('/api/me/match')
        ? new Response(null, { status: meMatch })
        : Response.json({ token: 'guest-2' }),
    );

  it('a seen session that is gone makes no new guest', async () => {
    await TOKENS.set('t1');
    localStorage.setItem(SEEN_KEY, '1');
    const f = api(401);
    const reload = vi.fn();
    const off = onSessionGone(() => checkSession(f, reload));
    const seen: string[] = [];
    await expect(withGuest('http://srv', TOKENS, join401(seen), f)).rejects.toMatchObject({
      code: 401,
    });
    off();
    expect(seen).toEqual(['t1']);
    expect(reload).toHaveBeenCalledOnce();
    expect(f.mock.calls.some(([u]) => String(u).includes('sign-in/anonymous'))).toBe(false);
  });

  it('an unseen token still gets a new guest, as before', async () => {
    await TOKENS.set('t1');
    const f = api(401);
    const reload = vi.fn();
    const off = onSessionGone(() => checkSession(f, reload));
    const seen: string[] = [];
    expect(await withGuest('http://srv', TOKENS, join401(seen), f)).toBe('guest-2');
    off();
    expect(seen).toEqual(['t1', 'guest-2']);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('watchSession', () => {
  it('asks on start and again when the page shows after the throttle', async () => {
    let now = 0;
    const f = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', f);
    await TOKENS.set('t1');
    const off = watchSession(() => now);
    await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    document.dispatchEvent(new Event('visibilitychange'));
    now = 31_000;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(2));
    off();
    vi.unstubAllGlobals();
  });
});
