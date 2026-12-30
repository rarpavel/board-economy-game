/**
 * Spec §25 З370, D631: a 13–17 answer in a browser whose cookie holds an account with a login never changes that
 * account. Its session ends here and the player who answered starts as a new guest with their own age.
 */
import { describe, expect, it } from 'vitest';
import { signInAfterAgeStep } from './guest.ts';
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

/** A server whose cookie holds an account (`isAnonymous: false`) with `minorUntil`; records calls and sign-in bodies. */
function server(minorUntil: string | null) {
  const calls: string[] = [];
  const signIns: unknown[] = [];
  let live = true;
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    calls.push(`${init?.method ?? 'GET'} ${path}`);
    if (path === '/api/auth/get-session') {
      return json(
        live
          ? {
              session: { token: 'account' },
              user: { nick: 'Олена', isAnonymous: false, minorUntil },
            }
          : null,
      );
    }
    if (path === '/api/auth/sign-out') {
      live = false;
      return json({ success: true });
    }
    if (path === '/api/auth/sign-in/anonymous') {
      signIns.push(init?.body === undefined ? null : JSON.parse(String(init.body)));
      return live ? json({ code: 'x' }, 400) : json({ token: 'teen', user: { nick: 'Новий 1' } });
    }
    return json(null, 404);
  }) as typeof fetch;
  return { fetch: f, calls, signIns };
}

describe('age step with an account cookie (З370, D631)', () => {
  it('a 13–17 answer ends the account session here and starts a new guest with that age', async () => {
    const store = memoryStore();
    const s = server(null);
    let restored = false;
    const nick = await signInAfterAgeStep(
      'http://srv',
      store,
      { minorUntil: '2031-05-01', onRestored: () => (restored = true) },
      s.fetch,
    );
    expect(s.calls).toEqual([
      'GET /api/auth/get-session',
      'POST /api/auth/sign-out',
      'POST /api/auth/sign-in/anonymous',
    ]);
    expect(s.signIns).toEqual([
      { minorUntil: '2031-05-01', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    ]);
    expect(store.value).toBe('teen');
    expect(nick).toBe('Новий 1');
    expect(restored).toBe(false);
  });

  it('a failed sign-out never takes the account back: the refusal stays', async () => {
    const store = memoryStore();
    const base = server(null);
    const f = (async (url: string | URL | Request, init?: RequestInit) =>
      new URL(String(url)).pathname === '/api/auth/sign-out'
        ? Promise.reject(new TypeError('offline'))
        : base.fetch(url, init)) as typeof fetch;
    await expect(
      signInAfterAgeStep('http://srv', store, { minorUntil: '2031-05-01' }, f),
    ).rejects.toMatchObject({ code: 400 });
    expect(store.value).toBeNull();
  });

  it('an adult answer brings the account back as it is', async () => {
    const store = memoryStore();
    const s = server(null);
    await signInAfterAgeStep('http://srv', store, { minorUntil: null }, s.fetch);
    expect(s.calls).toEqual(['GET /api/auth/get-session']);
    expect(store.value).toBe('account');
  });

  it('an account already 13–17 until a later month comes back as it is', async () => {
    const store = memoryStore();
    const s = server('2033-01-01T00:00:00.000Z');
    await signInAfterAgeStep('http://srv', store, { minorUntil: '2031-05-01' }, s.fetch);
    expect(s.calls).toEqual(['GET /api/auth/get-session']);
    expect(store.value).toBe('account');
  });
});
