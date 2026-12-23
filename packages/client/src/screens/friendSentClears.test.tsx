// @vitest-environment jsdom
/** Scenario audit r2 group 6 L5: «Запит надіслано» goes away once the friend accepts (they show up in the list). */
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

describe('«Запит надіслано» after the answer', () => {
  it('stays while the request is open and goes when the friend is in the list', async () => {
    let friends: unknown[] = [];
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const u = String(url);
      if (u.endsWith('/api/friends/requests') && init?.method === 'POST')
        return Response.json({ ok: 'sent' });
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
    act(() => host.querySelector<HTMLFormElement>('form.code-form')?.requestSubmit());
    await flush();
    const line = () => host.querySelector('[data-testid=friend-line]')?.textContent ?? '';
    expect(line()).toBe('Запит надіслано');
    await act(async () => vi.advanceTimersByTimeAsync(FRIENDS_POLL_MS));
    await flush();
    expect(line()).toBe('Запит надіслано');
    friends = [{ userId: 'u-2', nick: 'Макс', tag: 3564, status: { kind: 'online' } }];
    await act(async () => vi.advanceTimersByTimeAsync(FRIENDS_POLL_MS));
    await flush();
    expect(line()).toBe('');
  });
});
