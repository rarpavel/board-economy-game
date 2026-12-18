/** Issue 109: the provider flow in the browser (popup, form post, return channel, claim) and the same-window fallback. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountApi } from './account.ts';
import {
  parseSocialReturn,
  resumeSocialReturn,
  runSocial,
  SOCIAL_RETURN_KEY,
  type SocialEnv,
} from './social.ts';
import type { TokenStore } from './token-store.ts';

const CODE = 'A'.repeat(32);

function memoryTokens(): TokenStore & { value: string | null } {
  const store = {
    value: 'guest-tok' as string | null,
    get: async () => store.value,
    set: async (t: string) => {
      store.value = t;
    },
    clear: async () => {
      store.value = null;
    },
  };
  return store;
}

const answer = (status: number, json?: unknown): Response =>
  json === undefined ? new Response(null, { status }) : Response.json(json, { status });

function server(routes: Record<string, Response[]>) {
  return vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    const next = routes[path]?.shift();
    if (next === undefined) throw new Error(`unexpected ${path}`);
    return next;
  });
}

/** A browser whose popup and return channel the test drives. */
function fakeEnv(popupAllowed = true) {
  const popup = { closed: false, close: vi.fn() } as unknown as Window & { closed: boolean };
  const channel = { onmessage: null as ((e: MessageEvent) => void) | null, close: vi.fn() };
  let tick: (() => void) | null = null;
  const env: SocialEnv = {
    open: vi.fn(() => (popupAllowed ? popup : null)),
    post: vi.fn(),
    channel: () => channel,
    every: (_ms, fn) => {
      tick = fn;
      return () => {
        tick = null;
      };
    },
  };
  return {
    env,
    popup,
    channel,
    tick: () => tick?.(),
    send: (fragment: string) => channel.onmessage?.({ data: fragment } as MessageEvent),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('parseSocialReturn', () => {
  it('reads the result and a well-formed code only', () => {
    expect(parseSocialReturn(`#social=signedIn&code=${CODE}&popup=1`)).toEqual({
      result: 'signedIn',
      code: CODE,
    });
    expect(parseSocialReturn('social=linked')).toEqual({ result: 'linked', code: null });
    expect(parseSocialReturn('social=signedIn&code=short')).toEqual({
      result: 'signedIn',
      code: null,
    });
    expect(parseSocialReturn('social=whatever')).toBeNull();
    expect(parseSocialReturn('')).toBeNull();
  });
});

describe('runSocial', () => {
  it('popup: blank window first, ticket, form into the popup, result from the channel', async () => {
    const f = server({ '/api/account/social/start': [answer(200, { ticket: 't1' })] });
    const api = new AccountApi('http://s', memoryTokens(), f);
    const b = fakeEnv();
    const done = runSocial(api, 'http://s', 'google', 'link', b.env);
    expect(b.env.open).toHaveBeenCalledWith('about:blank', 'rl-social', expect.any(String));
    await vi.waitFor(() => expect(b.env.post).toHaveBeenCalled());
    expect(b.env.post).toHaveBeenCalledWith('http://s/api/account/social/go', 'rl-social', 't1');
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toEqual({
      provider: 'google',
      intent: 'link',
      popup: true,
    });
    b.send('social=linked&popup=1');
    expect(await done).toBe('linked');
    expect(b.channel.close).toHaveBeenCalled();
  });

  it('signedIn: the code is claimed and its token kept', async () => {
    const tokens = memoryTokens();
    const f = server({
      '/api/account/social/start': [answer(200, { ticket: 't1' })],
      '/api/account/social/claim': [answer(200, { token: 'account-tok' })],
    });
    const b = fakeEnv();
    const done = runSocial(
      new AccountApi('http://s', tokens, f),
      'http://s',
      'apple',
      'signIn',
      b.env,
    );
    await vi.waitFor(() => expect(b.env.post).toHaveBeenCalled());
    b.send(`social=signedIn&code=${CODE}&popup=1`);
    expect(await done).toBe('signedIn');
    expect(tokens.value).toBe('account-tok');
  });

  it('a refused start closes the popup: inMatch, or failed', async () => {
    const f = server({
      '/api/account/social/start': [answer(409, { error: 'inMatch' }), answer(500)],
    });
    const api = new AccountApi('http://s', memoryTokens(), f);
    const b = fakeEnv();
    expect(await runSocial(api, 'http://s', 'google', 'signIn', b.env)).toBe('inMatch');
    expect(b.popup.close).toHaveBeenCalled();
    expect(await runSocial(api, 'http://s', 'google', 'signIn', b.env)).toBe('failed');
    expect(b.env.post).not.toHaveBeenCalled();
  });

  it('the player closes the popup: cancelled', async () => {
    vi.useFakeTimers();
    const f = server({ '/api/account/social/start': [answer(200, { ticket: 't1' })] });
    const b = fakeEnv();
    const done = runSocial(
      new AccountApi('http://s', memoryTokens(), f),
      'http://s',
      'discord',
      'link',
      b.env,
    );
    await vi.waitFor(() => expect(b.env.post).toHaveBeenCalled());
    b.popup.closed = true;
    b.tick();
    b.tick();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await done).toBe('cancelled');
  });

  it('popup blocked: this window posts the form itself', async () => {
    const f = server({ '/api/account/social/start': [answer(200, { ticket: 't1' })] });
    const b = fakeEnv(false);
    void runSocial(
      new AccountApi('http://s', memoryTokens(), f),
      'http://s',
      'google',
      'link',
      b.env,
    );
    await vi.waitFor(() => expect(b.env.post).toHaveBeenCalled());
    expect(b.env.post).toHaveBeenCalledWith('http://s/api/account/social/go', '_self', 't1');
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toMatchObject({ popup: false });
  });
});

describe('resumeSocialReturn', () => {
  it('claims a kept sign-in once', async () => {
    const tokens = memoryTokens();
    const f = server({ '/api/account/social/claim': [answer(200, { token: 'account-tok' })] });
    const kept = new Map([[SOCIAL_RETURN_KEY, `social=signedIn&code=${CODE}`]]);
    const storage = {
      getItem: (k: string) => kept.get(k) ?? null,
      removeItem: (k: string) => void kept.delete(k),
    };
    const api = new AccountApi('http://s', tokens, f);
    expect(await resumeSocialReturn(api, storage)).toBe('signedIn');
    expect(tokens.value).toBe('account-tok');
    expect(await resumeSocialReturn(api, storage)).toBeNull();
  });
});
