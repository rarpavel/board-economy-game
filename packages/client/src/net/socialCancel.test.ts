// @vitest-environment jsdom
/**
 * З1030: a provider's flow left behind (the player closed the sign-in screen) never signs the device in later, neither
 * in the browser nor in an app shell.
 */
import { beforeEach, expect, it, vi } from 'vitest';
import type { AccountApi } from './account.ts';
import { listenAppReturn, runAppSocial } from './appSocial.ts';
import { cancelSocial, runSocial, type SocialEnv } from './social.ts';

const CODE = 'A'.repeat(32);
const KEY = 'K'.repeat(32);
beforeEach(() => localStorage.clear());

function browser(startSocial: () => Promise<{ ticket: string }>) {
  const claimSocial = vi.fn(async () => true);
  const channel = { onmessage: null as ((e: MessageEvent) => void) | null, close: vi.fn() };
  const popup = { close: vi.fn() } as unknown as Window;
  const env: SocialEnv = {
    open: () => popup,
    post: vi.fn(),
    channel: () => channel,
    after: () => () => undefined,
  };
  const api = { startSocial, claimSocial } as unknown as AccountApi;
  return { claimSocial, channel, popup, env, api };
}

it('the browser: the late result is not claimed', async () => {
  const b = browser(async () => ({ ticket: 't' }));
  const flow = runSocial(b.api, 'http://s', 'google', 'signIn', b.env);
  await vi.waitFor(() => expect(b.env.post).toHaveBeenCalled());
  cancelSocial();
  expect(await flow).toBe('cancelled');
  b.channel.onmessage?.({ data: `social=signedIn&code=${CODE}` } as MessageEvent);
  expect(b.claimSocial).not.toHaveBeenCalled();
});

it('the browser: left before the ticket came, the popup closes and the provider is never opened', async () => {
  let answer: (v: { ticket: string }) => void = () => undefined;
  const b = browser(() => new Promise((r) => (answer = r)));
  const flow = runSocial(b.api, 'http://s', 'google', 'signIn', b.env);
  cancelSocial();
  answer({ ticket: 't' });
  expect(await flow).toBe('cancelled');
  expect(b.popup.close).toHaveBeenCalled();
  expect(b.env.post).not.toHaveBeenCalled();
});

it('an app shell: the key is forgotten, so the late return proves nothing', async () => {
  const claimAppSocial = vi.fn(async () => 'failed' as const);
  const start = async () => ({ url: 'https://accounts.google.com/x', key: KEY });
  const api = { startAppSocial: start, claimAppSocial } as unknown as AccountApi;
  const settled = vi.fn();
  listenAppReturn(api, settled);
  const open = vi.fn();
  const flow = runAppSocial(api, 'google', 'signIn', open);
  await vi.waitFor(() => expect(open).toHaveBeenCalled());
  cancelSocial();
  expect(await flow).toBe('cancelled');
  window.rollisleSignInReturn?.(`app=${CODE}`);
  await vi.waitFor(() => expect(claimAppSocial).toHaveBeenCalledWith(CODE, null));
  expect(settled).not.toHaveBeenCalled();
});
