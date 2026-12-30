/** Spec §25 З1060: a new guest tells the server the device's time zone, so its quiet hours are the player's night. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guestToken, signInAfterAgeStep } from './guest.ts';
import type { TokenStore } from './token-store.ts';

function memoryStore(): TokenStore {
  let value: string | null = null;
  return {
    get: async () => value,
    set: async (t: string) => {
      value = t;
    },
    clear: async () => {
      value = null;
    },
  };
}

function server(): { fetch: typeof fetch; signIns: unknown[] } {
  const signIns: unknown[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    if (!new URL(String(url)).pathname.endsWith('/sign-in/anonymous'))
      return new Response('null', { status: 200 });
    signIns.push(init?.body === undefined ? null : JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ token: 'tok', user: {} }), { status: 200 });
  }) as typeof fetch;
  return { fetch: f, signIns };
}

const deviceIn = (timeZone: string | undefined): void => {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    timeZone,
  } as Intl.ResolvedDateTimeFormatOptions);
};
afterEach(() => vi.restoreAllMocks());

describe('the time zone of a new guest', () => {
  it('goes with the first sign-in', async () => {
    deviceIn('America/Toronto');
    const s = server();
    await guestToken('http://srv', memoryStore(), s.fetch);
    expect(s.signIns).toEqual([{ timeZone: 'America/Toronto' }]);
  });

  it('goes beside the answer of the age step', async () => {
    deviceIn('America/Toronto');
    const s = server();
    await signInAfterAgeStep('http://srv', memoryStore(), { minorUntil: '2031-05-01' }, s.fetch);
    expect(s.signIns).toEqual([{ minorUntil: '2031-05-01', timeZone: 'America/Toronto' }]);
  });

  it('a browser that does not say signs in as before', async () => {
    deviceIn(undefined);
    const s = server();
    await guestToken('http://srv', memoryStore(), s.fetch);
    expect(s.signIns).toEqual([null]);
  });
});
