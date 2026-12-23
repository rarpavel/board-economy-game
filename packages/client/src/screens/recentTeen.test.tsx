// @vitest-environment jsdom
/** Safety audit r2 H3 (D336): a 13–17 recent player comes without a nick; the row says so and still adds by id. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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

it('keeps a row whose nick is null, drops one with no nick field', () => {
  expect(
    parseRecent({
      players: [
        { userId: 't1', nick: null, tag: null, matchId: MATCH },
        { userId: 'x', tag: 1 },
      ],
    }),
  ).toEqual([{ userId: 't1', nick: null, tag: null, matchId: MATCH }]);
});

it('shows the placeholder instead of a nick, and «Додати» sends the id', async () => {
  const posts: unknown[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const u = String(url);
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body ?? 'null')));
      return Response.json({ ok: 'sent' });
    }
    if (u.endsWith('/recent'))
      return Response.json({ players: [{ userId: 't1', nick: null, tag: null, matchId: MATCH }] });
    return Response.json({ code: 'ABCD34', tag: 5, friends: [], incoming: [] });
  });
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Friends onBack={() => {}} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  for (let i = 0; i < 6; i++) await act(async () => Promise.resolve());
  const row = host.querySelector('[data-testid="recent-player"]');
  expect(row?.querySelector('.fr-nick')?.textContent).toBe('Гравець зі спільної партії');
  expect(row?.textContent).not.toContain('null');
  const add = [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent === 'Додати');
  expect(add).toBeDefined();
  await act(async () => add?.click());
  expect(posts).toContainEqual(expect.objectContaining({ toUserId: 't1', matchId: MATCH }));
});

it('the menu and the block confirmation name the player without a nick', async () => {
  const fetchFn = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/recent')
      ? Response.json({ players: [{ userId: 't1', nick: null, tag: null, matchId: null }] })
      : Response.json({ code: 'ABCD34', tag: 5, friends: [], incoming: [] }),
  );
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Friends onBack={() => {}} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  for (let i = 0; i < 6; i++) await act(async () => Promise.resolve());
  const more = host.querySelector<HTMLButtonElement>('[data-testid="recent-player"] .fr-more');
  expect(more?.getAttribute('aria-label')).toBe('Гравець зі спільної партії');
  await act(async () => more?.click());
  const block = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === 'Заблокувати',
  );
  await act(async () => block?.click());
  expect(host.querySelector('[data-testid="block-confirm"]')?.textContent).toContain(
    'Заблокувати цього гравця?',
  );
});
