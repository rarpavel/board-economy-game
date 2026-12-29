// @vitest-environment jsdom
/** З1041 (menus clarity audit r1 H2): a refused code in «Друзі» says where a room code goes, and only then. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Friends } from './Friends.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => localStorage.clear());

describe('a refused friend code', () => {
  it.each([
    ['notFound', 'Якщо це код кімнати, введи його у вкладці «Грати», кнопка «Ввести код»'],
    ['alreadyFriends', null],
  ])('%s', async (error, hint) => {
    localStorage.setItem('rollisle.session', 'tok');
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const u = String(url);
      if (u.endsWith('/api/friends/requests') && init?.method === 'POST')
        return Response.json({ refused: error }, { status: 409 });
      if (u.endsWith('/api/friends'))
        return Response.json({ code: 'ABCD34', tag: 5, friends: [], incoming: [] });
      return Response.json([]);
    });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Friends onBack={() => {}} fetchFn={fetchFn} code="wxyk34" />
        </I18nProvider>,
      ),
    );
    const flush = async (): Promise<void> => {
      for (let i = 0; i < 8; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
    };
    await flush();
    act(() => host.querySelector<HTMLFormElement>('form.code-form')?.requestSubmit());
    await flush();
    expect(host.querySelector('[data-testid=friend-line]')?.textContent).not.toBe('');
    const got = host.querySelector('[data-testid=friend-room-code]')?.textContent ?? null;
    expect(got).toBe(hint);
    act(() => root.unmount());
    host.remove();
  });
});
