// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseRecent } from '../net/friends.ts';
import { Friends } from './Friends.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MATCH = '0f8fad5b-d9cb-469f-a165-70867728950e';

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
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await act(async () => Promise.resolve());
};
const button = (scope: ParentNode, text: string): HTMLButtonElement | undefined =>
  [...scope.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text);

describe('recent players (issue 110 decision 8)', () => {
  it('keeps a uuid match id, else null (only the code adds them then)', () => {
    expect(
      parseRecent({
        players: [
          { userId: 'u1', nick: 'Лис', tag: 3, matchId: MATCH },
          { userId: 'u2', nick: 'Кіт', tag: null, matchId: null },
          { userId: 'u3', nick: 'Сич', matchId: 'x' },
          { nick: 'без id' },
        ],
      })?.map((p) => p.matchId),
    ).toEqual([MATCH, null, null]);
    expect(parseRecent({})).toBeNull();
  });
});

describe('«Друзі»: recent, block and report (decisions 3, 5, 8)', () => {
  it('adds a recent player in one tap, blocks a friend after the confirmation, reports a nick', async () => {
    const posts: { url: string; body: unknown }[] = [];
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const u = String(url);
      if (init?.method === 'POST') {
        posts.push({ url: u, body: JSON.parse(String(init.body ?? 'null')) });
        return u.endsWith('/api/friends/requests')
          ? Response.json({ ok: 'sent' })
          : Response.json({});
      }
      if (u.endsWith('/recent'))
        return Response.json({
          players: [
            { userId: 'r1', nick: 'Лис', tag: 3, matchId: MATCH },
            { userId: 'r2', nick: 'Сич', tag: 4, matchId: null },
          ],
        });
      return Response.json({
        code: 'ABCD34',
        tag: 5,
        friends: [{ userId: 'f1', nick: 'Кіт', tag: 7, status: { kind: 'online' } }],
        incoming: [],
      });
    });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Friends onBack={() => {}} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const rows = [...host.querySelectorAll<HTMLElement>('[data-testid=recent-player]')];
    expect(rows).toHaveLength(2);
    expect(rows[1] && button(rows[1], 'Додати')).toBeUndefined();
    act(() => (rows[0] && button(rows[0], 'Додати'))?.click());
    await flush();
    expect(posts[0]?.url).toMatch(/\/api\/friends\/requests$/);
    expect(posts[0]?.body).toEqual({ source: 'after_game', toUserId: 'r1', matchId: MATCH });
    expect(host.querySelector('[data-testid=friend-line]')?.textContent).toBe('Запит надіслано');

    const friend = (): HTMLElement =>
      host.querySelector<HTMLElement>('[data-testid=friend]') as HTMLElement;
    act(() => button(friend(), '…')?.click());
    act(() => button(friend(), 'Заблокувати')?.click());
    expect(friend().querySelector('[data-testid=block-confirm]')?.textContent).toContain(
      'Заблокувати Кіт #0007?',
    );
    act(() =>
      button(
        friend().querySelector('[data-testid=block-confirm]') as HTMLElement,
        'Заблокувати',
      )?.click(),
    );
    await flush();
    expect(posts[1]?.url).toMatch(/\/api\/blocks$/);
    expect(posts[1]?.body).toEqual({ userId: 'f1' });
    expect(host.querySelector('[data-testid=friends-note]')?.textContent).toBe('Заблоковано');

    const recentRow = host.querySelectorAll<HTMLElement>(
      '[data-testid=recent-player]',
    )[1] as HTMLElement;
    act(() => button(recentRow, '…')?.click());
    act(() => button(recentRow, 'Поскаржитися на нік')?.click());
    await flush();
    expect(posts[2]?.body).toEqual({ userId: 'r2', kind: 'nick' });
    expect(host.querySelector('[data-testid=friends-note]')?.textContent).toBe('Скаргу надіслано');
  });
});
