// @vitest-environment jsdom
/** Scenario audit r3 g4 L-6: the `/f/` card says «Тепер ви друзі» once its owner is in the list. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Friends, FRIENDS_POLL_MS } from './Friends.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.setItem('rollisle.session', 'tok');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.useRealTimers();
});
const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await act(async () => Promise.resolve());
};

describe('friend link card after the answer', () => {
  for (const [nick, tag] of [
    ['Зоя', 4021],
    [null, null],
  ] as const)
    it(`goes from «Запит надіслано» to «Тепер ви друзі» (${nick === null ? 'no nick' : 'nick'})`, async () => {
      let friends: unknown[] = [];
      const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
        const u = String(url);
        if (u.endsWith('/api/friends/requests') && init?.method === 'POST')
          return Response.json({ ok: 'sent' });
        if (u.includes('/api/friends/code/')) return Response.json({ own: false, nick, tag });
        if (u.endsWith('/api/friends'))
          return Response.json({ code: 'ABCD34', tag: 5, friends, incoming: [] });
        return Response.json([]);
      });
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <Friends onBack={() => {}} fetchFn={fetchFn} code="wxyk34" />
          </I18nProvider>,
        ),
      );
      await flush();
      act(() => host.querySelector<HTMLButtonElement>('[data-testid=friend-link-add]')?.click());
      await flush();
      const line = () => host.querySelector('[data-testid=friend-link-line]')?.textContent ?? '';
      expect(line()).toBe('Запит надіслано');
      friends = [{ userId: 'u-z', nick: 'Зоя', tag: 4021, status: { kind: 'online' } }];
      await act(async () => vi.advanceTimersByTimeAsync(FRIENDS_POLL_MS));
      await flush();
      expect(line()).toBe('Тепер ви друзі');
      expect(host.querySelector('[data-testid=friend-link-add]')).toBeNull();
    });
});
