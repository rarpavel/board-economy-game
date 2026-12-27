/**
 * Spec §25 З330: a browser that lost localStorage but kept the server's session cookie (one address for page and
 * server) gets that session back instead of a dead end at the age step.
 */
import { describe, expect, it } from 'vitest';
import { guestToken, signInAfterAgeStep } from './guest.ts';
import type { TokenStore } from './token-store.ts';

function memoryStore(): TokenStore & { value: string | null } {
  const s = {
    value: null as string | null,
    get: async () => s.value,
    set: async (t: string) => {
      s.value = t;
    },
    clear: async () => {
      s.value = null;
    },
  };
  return s;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const REFUSED = { code: 'ANONYMOUS_USERS_CANNOT_SIGN_IN_AGAIN_ANONYMOUSLY', message: 'x' };

/** A server whose cookie holds `cookie` (null: none); records `METHOD path`. */
function server(cookie: { token: string; nick: string; minorUntil?: string | null } | null): {
  fetch: typeof fetch;
  calls: string[];
} {
  const calls: string[] = [];
  let live = cookie;
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    calls.push(`${init?.method ?? 'GET'} ${path}`);
    if (path === '/api/auth/get-session') {
      return json(
        live === null
          ? null
          : {
              session: { token: live.token },
              user: { nick: live.nick, isAnonymous: true, minorUntil: live.minorUntil ?? null },
            },
      );
    }
    if (path === '/api/auth/sign-out') {
      live = null;
      return json({ success: true });
    }
    if (path === '/api/auth/sign-in/anonymous') {
      if (live !== null) return json(REFUSED, 400);
      return json({ token: 'new', user: { nick: 'Новий 1' } });
    }
    return json(null, 404);
  }) as typeof fetch;
  return { fetch: f, calls };
}

describe('З330: the cookie session comes back', () => {
  it('a hub token without localStorage: the refused sign-in takes the cookie session back', async () => {
    const store = memoryStore();
    const s = server({ token: 'old', nick: 'Маяк 1234' });
    expect(await guestToken('http://srv', store, s.fetch)).toBe('old');
    expect(store.value).toBe('old');
    expect(s.calls).toEqual(['POST /api/auth/sign-in/anonymous', 'GET /api/auth/get-session']);
  });

  it('a refusal with no session to take back still throws its status (not a quiet guest)', async () => {
    const store = memoryStore();
    const f = (async () => json(REFUSED, 400)) as unknown as typeof fetch;
    await expect(guestToken('http://srv', store, f)).rejects.toMatchObject({ code: 400 });
    expect(store.value).toBeNull();
  });

  it('the age step takes the cookie session back with its nick and the server age record', async () => {
    const store = memoryStore();
    const s = server({ token: 'old', nick: 'Маяк 1234', minorUntil: '2099-04-01T00:00:00.000Z' });
    let seen: string | null | undefined;
    const nick = await signInAfterAgeStep(
      'http://srv',
      store,
      { minorUntil: null, onRestored: (m) => (seen = m) },
      s.fetch,
    );
    expect(nick).toBe('Маяк 1234');
    expect(store.value).toBe('old');
    expect(seen).toBe('2099-04-01');
    expect(s.calls).toEqual(['GET /api/auth/get-session']);
  });

  it('the age step without a cookie session makes a new guest as before', async () => {
    const store = memoryStore();
    const s = server(null);
    let restored = false;
    const nick = await signInAfterAgeStep(
      'http://srv',
      store,
      { onRestored: () => (restored = true) },
      s.fetch,
    );
    expect(nick).toBe('Новий 1');
    expect(store.value).toBe('new');
    expect(restored).toBe(false);
  });

  it('a device that started over ends the cookie session first and never takes it back', async () => {
    const store = memoryStore();
    const s = server({ token: 'old', nick: 'Маяк 1234' });
    const nick = await signInAfterAgeStep('http://srv', store, { cookie: 'drop' }, s.fetch);
    expect(nick).toBe('Новий 1');
    expect(store.value).toBe('new');
    expect(s.calls).toEqual(['POST /api/auth/sign-out', 'POST /api/auth/sign-in/anonymous']);
  });

  it('a sign-out that fails leaves the cookie session alone, but it never comes back: the refusal stays', async () => {
    const store = memoryStore();
    const s = server({ token: 'old', nick: 'Маяк 1234' });
    const failing = (async (url: string | URL | Request, init?: RequestInit) =>
      new URL(String(url)).pathname === '/api/auth/sign-out'
        ? json(null, 503)
        : s.fetch(url, init)) as typeof fetch;
    await expect(
      signInAfterAgeStep('http://srv', store, { cookie: 'drop' }, failing),
    ).rejects.toMatchObject({ code: 400 });
    expect(store.value).toBeNull();
  });

  it('an adult by the server record: onRestored gets null', async () => {
    const store = memoryStore();
    const s = server({ token: 'old', nick: 'Маяк 1234', minorUntil: '2001-01-01T00:00:00.000Z' });
    let seen: string | null | undefined;
    await signInAfterAgeStep('http://srv', store, { onRestored: (m) => (seen = m) }, s.fetch);
    expect(seen).toBeNull();
  });
});
