/**
 * A busy server's answer (429, 5xx) to «whose cookie is this» is not «nobody's»: the age step asks again instead of
 * signing in a new guest over an account's cookie (З330).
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

describe('age step while the server is busy', () => {
  it.each([429, 503])(
    '%i on the session check: no new guest, the next try finds it',
    async (code) => {
      const store = memoryStore();
      const calls: string[] = [];
      let busy = true;
      const f = (async (url: string | URL | Request) => {
        const path = new URL(String(url)).pathname;
        calls.push(path);
        if (path !== '/api/auth/get-session')
          return json({ token: 'new', user: { nick: 'Новий 1' } });
        return busy
          ? json({ message: 'busy' }, code)
          : json({ session: { token: 'account' }, user: { nick: 'Олена', isAnonymous: false } });
      }) as typeof fetch;

      await expect(signInAfterAgeStep('http://srv', store, {}, f)).rejects.toMatchObject({ code });
      expect(store.value).toBeNull();
      expect(calls).toEqual(['/api/auth/get-session']);

      busy = false;
      expect(await signInAfterAgeStep('http://srv', store, {}, f)).toBe('Олена');
      expect(store.value).toBe('account');
    },
  );
});
