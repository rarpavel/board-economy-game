// @vitest-environment jsdom
/** Google in the app shells: the page opens Google's address and claims what the shell hands back. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasAppSignIn } from '../app/nativeApp.ts';
import { AccountApi } from './account.ts';
import { listenAppReturn, parseAppReturn, runAppSocial } from './appSocial.ts';
import { resumeSocialReturn, runSocial, SOCIAL_RETURN_KEY } from './social.ts';
import type { TokenStore } from './token-store.ts';

const CODE = 'A'.repeat(32);
const URL_G = 'https://accounts.google.com/o/oauth2/v2/auth?state=app-x';
const START = '/api/account/social/app/start';
const CLAIM = '/api/account/social/app/claim';

function setup(routes: Record<string, Response[]>) {
  const tokens = { value: 'guest-tok' as string | null };
  const store: TokenStore = {
    get: async () => tokens.value,
    set: async (t: string) => void (tokens.value = t),
    clear: async () => void (tokens.value = null),
  };
  const f = vi.fn<typeof fetch>(async (url) => {
    const next = routes[new URL(String(url)).pathname]?.shift();
    if (next === undefined) throw new Error(`unexpected ${String(url)}`);
    return next;
  });
  return { api: new AccountApi('http://s', store, f), tokens, f };
}
const json = (body: unknown, status = 200) => Response.json(body, { status });
const back = (fragment: string) => window.rollisleSignInReturn?.(fragment);

afterEach(() => {
  delete window.rollisleSignInReturn;
  vi.restoreAllMocks();
});

it('only shells from 1.1 on come back from the browser', () => {
  for (const [ua, yes] of [
    ['RollisleApp/1', false],
    ['RollisleApp/1.0', false],
    ['RollisleApp/1.1', true],
    ['RollisleApp/1.12', true],
    ['RollisleApp/2', true],
    ['Chrome/146', false],
  ] as const)
    expect(hasAppSignIn(`Mozilla/5.0 ${ua}`), ua).toBe(yes);
});

it('both shells carry the mark that shows the button', () => {
  const at = (p: string) => readFileSync(join(import.meta.dirname, '../../../../apps', p), 'utf8');
  for (const file of ['mobile/capacitor.config.json', 'desktop/main.cjs'])
    expect(hasAppSignIn(/RollisleApp\/[\d.]+/.exec(at(file))?.[0] ?? ''), file).toBe(true);
});

it('reads only a well-formed code or a known error', () => {
  expect(parseAppReturn(`app=${CODE}`)).toEqual({ code: CODE });
  expect(parseAppReturn('app-error=cancelled')).toEqual({ error: 'cancelled' });
  for (const bad of ['app=short', 'app-error=x', `social=signedIn&code=${CODE}`, ''])
    expect(parseAppReturn(bad)).toBeNull();
});

describe('a flow', () => {
  it('opens Google’s address, waits for the shell and keeps the new token', async () => {
    const s = setup({
      [START]: [json({ url: URL_G })],
      [CLAIM]: [json({ result: 'signedIn', token: 'account-tok' })],
    });
    listenAppReturn(s.api, () => expect.unreachable());
    const open = vi.fn();
    const done = runAppSocial(s.api, 'google', 'signIn', open);
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith(URL_G));
    expect(back('garbage')).toBe(true);
    expect(back(`app=${CODE}`)).toBe(true);
    expect(await done).toBe('signedIn');
    expect(s.tokens.value).toBe('account-tok');
  });

  it('linked keeps the token; a cancelled one asks the server nothing', async () => {
    const s = setup({
      [START]: [json({ url: URL_G }), json({ url: URL_G })],
      [CLAIM]: [json({ result: 'linked' })],
    });
    listenAppReturn(s.api, () => undefined);
    const open = vi.fn();
    const first = runAppSocial(s.api, 'google', 'link', open);
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    back(`app=${CODE}`);
    expect(await first).toBe('linked');
    expect(s.tokens.value).toBe('guest-tok');
    const second = runAppSocial(s.api, 'google', 'link', open);
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    back('app-error=cancelled');
    expect(await second).toBe('cancelled');
    expect(s.f).toHaveBeenCalledTimes(3);
  });

  it('a refused start opens nothing; a new tap replaces the flow that waits', async () => {
    const s = setup({
      [START]: [
        json({ error: 'inMatch' }, 409),
        json({}, 404),
        json({ url: URL_G }),
        json({ url: URL_G }),
      ],
    });
    const open = vi.fn();
    expect(await runAppSocial(s.api, 'google', 'signIn', open)).toBe('inMatch');
    expect(await runAppSocial(s.api, 'google', 'signIn', open)).toBe('failed');
    expect(open).not.toHaveBeenCalled();
    const first = runAppSocial(s.api, 'google', 'link', open);
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    void runAppSocial(s.api, 'google', 'link', open);
    expect(await first).toBe('cancelled');
  });

  it('runSocial takes this way in a shell', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/146 RollisleApp/1.1');
    const s = setup({ [START]: [json({ error: 'inMatch' }, 409)] });
    expect(await runSocial(s.api, 'http://s', 'google', 'signIn')).toBe('inMatch');
  });
});

describe('a return no screen waits for', () => {
  it('tells the app only when the player changed; a planted code does nothing', async () => {
    const s = setup({ [CLAIM]: [json({}, 404), json({ result: 'linked' })] });
    // The flow of the test before may still wait in this module: end it.
    back('app-error=cancelled');
    const settled = vi.fn();
    listenAppReturn(s.api, settled);
    back('app-error=cancelled');
    back(`app=${CODE}`);
    await vi.waitFor(() => expect(s.f).toHaveBeenCalledTimes(1));
    back(`app=${CODE}`);
    await vi.waitFor(() => expect(settled).toHaveBeenCalledExactlyOnceWith('linked'));
  });

  it('after a cold start the kept code is claimed once', async () => {
    const s = setup({ [CLAIM]: [json({ result: 'signedIn', token: 'account-tok' })] });
    const kept = new Map([[SOCIAL_RETURN_KEY, `app=${CODE}`]]);
    const storage = {
      getItem: (k: string) => kept.get(k) ?? null,
      removeItem: (k: string) => void kept.delete(k),
    };
    expect(await resumeSocialReturn(s.api, storage)).toBe('signedIn');
    expect(s.tokens.value).toBe('account-tok');
    expect(await resumeSocialReturn(s.api, storage)).toBeNull();
  });
});
