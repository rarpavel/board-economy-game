// @vitest-environment jsdom
/**
 * Safety audit r1 M2 (D323): «Друзі» lists the players this user blocked, each with «Розблокувати»; the section is
 * not shown when nobody is blocked.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Friends } from './Friends.tsx';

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
});
const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

it('a blocked player is listed with «Розблокувати»; after it the list reloads without them', async () => {
  let blocked = [{ userId: 'u-x', nick: 'Лис', tag: 7 }];
  const deletes: unknown[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method === 'DELETE') {
      deletes.push(JSON.parse(String(init.body)));
      blocked = [];
      return Response.json({});
    }
    if (String(url).endsWith('/recent')) return Response.json({ players: [] });
    return Response.json({ code: 'ABCD34', tag: 1, friends: [], incoming: [], blocked });
  });
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Friends onBack={() => {}} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  await flush();
  const section = host.querySelector('[data-testid="blocked"]');
  expect(section?.querySelector('h2')?.textContent).toBe('Заблоковані');
  expect(section?.querySelector('[data-testid="blocked-player"]')?.textContent).toContain(
    'Лис #0007',
  );
  await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="unblock"]')?.click());
  await flush();
  expect(deletes).toEqual([{ userId: 'u-x' }]);
  expect(host.querySelector('[data-testid="blocked"]')).toBeNull();
  expect(host.querySelector('[data-testid="friends-note"]')?.textContent).toBe(
    'Розблоковано. Дружба сама не повернеться',
  );
});

it('no section when nobody is blocked or the server does not send the list', async () => {
  const fetchFn = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/recent')
      ? Response.json({ players: [] })
      : Response.json({ code: 'ABCD34', tag: 1, friends: [], incoming: [] }),
  );
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Friends onBack={() => {}} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  await flush();
  expect(host.querySelector('[data-testid="friends-add"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="blocked"]')).toBeNull();
});

it('a blocked player of 13–17 comes without a nick and reads «Заблокований гравець»', async () => {
  const fetchFn = vi.fn<typeof fetch>(async (url) => {
    if (String(url).endsWith('/recent')) return Response.json({ players: [] });
    return Response.json({
      code: 'ABCD34',
      tag: 1,
      friends: [],
      incoming: [],
      blocked: [{ userId: 'u-teen', nick: null, tag: null }],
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
  const row = host.querySelector('[data-testid="blocked-player"]');
  expect(row?.textContent).toContain('Заблокований гравець');
  expect(row?.querySelector('[data-testid="unblock"]')).not.toBeNull();
});
