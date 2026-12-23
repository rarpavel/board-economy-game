// @vitest-environment jsdom
/**
 * Safety audit r1 H3 (D314): a report names its reason. The player card keeps «Поскаржитися на нік» and adds «Інша
 * скарга» (requests and invites, behaviour in the game, something else); a friend request row gets block and report.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { applyMessage, emptySession, type RoomSession } from '../net/session.ts';
import { Friends } from '../screens/Friends.tsx';
import { PersonActions, personName } from './PersonActions.tsx';
import { usePeople, type PeopleView } from './usePeople.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MATCH = '0f8fad5b-d9cb-469f-a165-70867728950e';
const REQ = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';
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
const byTestId = (id: string): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);

function Card({ s, fetchFn }: { s: RoomSession; fetchFn: typeof fetch }) {
  const people: PeopleView = usePeople(s, fetchFn);
  const p = people.bySeat.get(1);
  return p === undefined ? null : (
    <PersonActions person={p} name={personName(p, '2')} people={people} />
  );
}

it('the player card reports behaviour in the game with the match', async () => {
  const posts: unknown[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)));
    return init?.method === 'POST'
      ? Response.json({})
      : Response.json({ code: 'ABCD34', tag: 1, friends: [], incoming: [] });
  });
  const base = { ...emptySession(MATCH), welcome: { seat: 0 } } as unknown as RoomSession;
  const s = applyMessage(base, {
    type: 'players',
    seats: [
      { seat: 0, userId: 'me', nick: 'Я', tag: 1 },
      { seat: 1, userId: 'u-x', nick: 'Лис', tag: 2 },
    ],
  });
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Card s={s} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  await flush();
  act(() => byTestId('report-more')?.click());
  expect(host.querySelector('[data-testid="report-reasons"]')?.textContent).toContain(
    'На що скарга?',
  );
  await act(async () => byTestId('report-behavior')?.click());
  await flush();
  expect(posts).toEqual([{ userId: 'u-x', kind: 'behavior', matchId: MATCH }]);
  expect(host.querySelector('[data-testid="report-reasons"]')).toBeNull();
  expect(host.querySelector('[data-testid="person-note"]')?.textContent).toBe('Скаргу надіслано');
});

it('a reason picked while another report still runs keeps the reasons open (nothing was sent)', async () => {
  const posts: unknown[] = [];
  let release: (() => void) | undefined;
  const fetchFn = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method !== 'POST')
      return Response.json({ code: 'ABCD34', tag: 1, friends: [], incoming: [] });
    posts.push(JSON.parse(String(init.body)));
    await new Promise<void>((r) => (release = r));
    return Response.json({});
  });
  const base = { ...emptySession(MATCH), welcome: { seat: 0 } } as unknown as RoomSession;
  const s = applyMessage(base, {
    type: 'players',
    seats: [
      { seat: 0, userId: 'me', nick: 'Я', tag: 1 },
      { seat: 1, userId: 'u-x', nick: 'Лис', tag: 2 },
    ],
  });
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Card s={s} fetchFn={fetchFn} />
      </I18nProvider>,
    ),
  );
  await flush();
  act(() => byTestId('report-more')?.click());
  await act(async () => byTestId('report-behavior')?.click());
  await act(async () => byTestId('report-other')?.click());
  await flush();
  expect(posts).toEqual([{ userId: 'u-x', kind: 'behavior', matchId: MATCH }]);
  expect(host.querySelector('[data-testid="report-reasons"]')).not.toBeNull();
  release?.();
  await flush();
  expect(host.querySelector('[data-testid="report-reasons"]')).toBeNull();
});

it('a friend request row: report the request, or block the sender after the confirmation', async () => {
  const posts: { url: string; body: unknown }[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method === 'POST') {
      posts.push({ url: String(url), body: JSON.parse(String(init.body ?? 'null')) });
      return Response.json({});
    }
    if (String(url).endsWith('/recent')) return Response.json({ players: [] });
    return Response.json({
      code: 'ABCD34',
      tag: 1,
      friends: [],
      incoming: [{ id: REQ, fromUserId: 'u-bad', nick: 'Хтось', tag: 9 }],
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
  act(() => byTestId('request-more')?.click());
  await act(async () => byTestId('report-request')?.click());
  await flush();
  expect(posts[0]).toEqual({
    url: expect.stringMatching(/\/api\/reports$/),
    body: { userId: 'u-bad', kind: 'request' },
  });
  act(() => byTestId('request-more')?.click());
  const block = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === 'Заблокувати',
  );
  act(() => block?.click());
  const confirm = host.querySelector('[data-testid="block-confirm"]');
  await act(async () =>
    [...(confirm?.querySelectorAll<HTMLButtonElement>('button') ?? [])][0]?.click(),
  );
  await flush();
  expect(posts[1]).toEqual({
    url: expect.stringMatching(/\/api\/blocks$/),
    body: { userId: 'u-bad' },
  });
});
