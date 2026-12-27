/**
 * Spec §25 З370 (scenario audit r5 group 5 M-2): a teen in a browser whose cookie holds an adult's session answers
 * 13–17 at the age step; the answer is taken, and an older answer never lifts a stored 13–17 record.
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

/** A server whose cookie holds a session with `minorUntil` (ISO or null); records calls and their bodies. */
function server(minorUntil: string | null, minorStatus = 200) {
  const calls: string[] = [];
  const bodies: unknown[] = [];
  const auths: (string | null)[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    calls.push(`${init?.method ?? 'GET'} ${path}`);
    if (path === '/api/auth/get-session') {
      return json({
        session: { token: 'old' },
        user: { nick: 'Маяк 1234', isAnonymous: true, minorUntil },
      });
    }
    if (path === '/api/me/minor') {
      bodies.push(JSON.parse(String(init?.body)));
      auths.push(new Headers(init?.headers).get('authorization'));
      return json({ policy: {} }, minorStatus);
    }
    return json(null, 404);
  }) as typeof fetch;
  return { fetch: f, calls, bodies, auths };
}

describe('age step for a player who came back by cookie (З370)', () => {
  it('an adult record takes the 13–17 answer on the server and on the device', async () => {
    const store = memoryStore();
    const s = server(null);
    let seen: string | null | undefined;
    await signInAfterAgeStep(
      'http://srv',
      store,
      { minorUntil: '2031-05-01', onRestored: (m) => (seen = m) },
      s.fetch,
    );
    expect(s.calls).toEqual(['GET /api/auth/get-session', 'POST /api/me/minor']);
    expect(s.bodies).toEqual([{ minorUntil: '2031-05-01' }]);
    expect(s.auths).toEqual(['Bearer old']);
    expect(seen).toBe('2031-05-01');
    expect(store.value).toBe('old');
  });

  it('an older answer never lifts a stored 13–17 record', async () => {
    const s = server('2031-05-01T00:00:00.000Z');
    let seen: string | null | undefined;
    await signInAfterAgeStep(
      'http://srv',
      memoryStore(),
      { minorUntil: null, onRestored: (m) => (seen = m) },
      s.fetch,
    );
    expect(s.calls).toEqual(['GET /api/auth/get-session']);
    expect(seen).toBe('2031-05-01');
  });

  it('a stored record that lasts longer stays as it is', async () => {
    const s = server('2031-05-01T00:00:00.000Z');
    let seen: string | null | undefined;
    await signInAfterAgeStep(
      'http://srv',
      memoryStore(),
      { minorUntil: '2029-01-01', onRestored: (m) => (seen = m) },
      s.fetch,
    );
    expect(s.calls).toEqual(['GET /api/auth/get-session']);
    expect(seen).toBe('2031-05-01');
  });

  it('a refused answer keeps nothing, so the step asks again', async () => {
    const store = memoryStore();
    const s = server(null, 500);
    await expect(
      signInAfterAgeStep('http://srv', store, { minorUntil: '2031-05-01' }, s.fetch),
    ).rejects.toMatchObject({ code: 500 });
    expect(store.value).toBeNull();
  });
});
