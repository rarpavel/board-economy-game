// @vitest-environment jsdom
/** Safety audit r1 C2 (D310): «Змінити код» after a confirmation, «Хто може надіслати запит», the `closed` refusal. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseFriends } from '../net/friends.ts';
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
  for (let i = 0; i < 6; i++) await act(async () => Promise.resolve());
};
const button = (scope: ParentNode, text: string): HTMLButtonElement | undefined =>
  [...scope.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text);

it('reads `requestsFrom`; anything else is null (the choice is not shown)', () => {
  const base = { code: 'ABCD34', friends: [], incoming: [] };
  expect(parseFriends({ ...base, requestsFrom: 'played' })?.requestsFrom).toBe('played');
  expect(parseFriends({ ...base, requestsFrom: 'x' })?.requestsFrom).toBeNull();
  expect(parseFriends(base)?.requestsFrom).toBeNull();
});

it('changes the code after a confirmation, stores who may send, and names a closed player', async () => {
  let code = 'ABCD34';
  let from = 'played';
  const calls: string[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const u = String(url);
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${u.replace(/^.*\/api/, '/api')}`);
    if (u.endsWith('/api/friends/code') && method === 'POST') {
      code = 'NEWC0D';
      return Response.json({ code });
    }
    if (u.endsWith('/api/friends/requests-from') && method === 'PUT') {
      from = (JSON.parse(String(init?.body)) as { requestsFrom: string }).requestsFrom;
      return Response.json({ requestsFrom: from });
    }
    if (u.endsWith('/api/friends/requests'))
      return Response.json({ refused: 'closed' }, { status: 409 });
    if (u.endsWith('/recent')) return Response.json({ players: [] });
    return Response.json({ code, tag: 5, requestsFrom: from, friends: [], incoming: [] });
  });
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Friends onBack={() => {}} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  await flush();
  expect(host.querySelector('[data-testid="my-code"]')?.textContent).toBe('ABCD34');

  // A tap asks first; nothing is sent until the confirmation.
  act(() => host.querySelector<HTMLButtonElement>('[data-testid="change-code"]')?.click());
  const ask = host.querySelector('[data-testid="change-code-confirm"]');
  expect(ask?.textContent).toContain('Старий код перестане діяти');
  expect(calls.some((c) => c.startsWith('POST /api/friends/code'))).toBe(false);
  await act(async () => (ask === null ? undefined : button(ask, 'Змінити код'))?.click());
  await flush();
  expect(host.querySelector('[data-testid="my-code"]')?.textContent).toBe('NEWC0D');
  expect(host.querySelector('[data-testid="friends-note"]')?.textContent).toBe(
    'Код змінено: старий більше не діє',
  );

  // The choice shows the stored value and stores a new one.
  const select = host.querySelector('[data-testid="requests-from"]');
  expect(select?.textContent).toContain('Лише гравці зі спільних партій');
  act(() => select?.querySelector<HTMLElement>('[role="combobox"]')?.click());
  const off = [...host.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.textContent === 'Ніхто',
  );
  await act(async () => off?.click());
  await flush();
  expect(from).toBe('off');
  expect(host.querySelector('[data-testid="requests-from"]')?.textContent).toContain('Ніхто');

  // A friend's code that refuses: the line says so, not «такого коду немає».
  const input = host.querySelector<HTMLInputElement>('[data-testid="friend-code"]');
  if (input === null) throw new Error('no code field');
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    set?.call(input, 'QWER34');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () =>
    host
      .querySelector('form.code-form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  await flush();
  expect(host.querySelector('[data-testid="friend-line"]')?.textContent).toBe(
    'Цей гравець зараз не приймає запитів',
  );
});

it('past the daily limit «Змінити код» says so, not «no connection»', async () => {
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const u = String(url);
    if (u.endsWith('/api/friends/code') && init?.method === 'POST')
      return new Response(null, { status: 429 });
    if (u.endsWith('/recent')) return Response.json({ players: [] });
    return Response.json({
      code: 'ABCD34',
      tag: 5,
      requestsFrom: 'all',
      friends: [],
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
  act(() => host.querySelector<HTMLButtonElement>('[data-testid="change-code"]')?.click());
  const ask = host.querySelector('[data-testid="change-code-confirm"]');
  await act(async () => (ask === null ? undefined : button(ask, 'Змінити код'))?.click());
  await flush();
  expect(host.querySelector('[data-testid="friends-note"]')?.textContent).toBe(
    'Код можна змінити 5 разів на добу, спробуй завтра',
  );
  expect(host.querySelector('[data-testid="my-code"]')?.textContent).toBe('ABCD34');
});
