// @vitest-environment jsdom
/** Issue 110 decision 9: the person part of the player card and the results, from the room's `players`. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { applyMessage, emptySession, type RoomSession } from '../net/session.ts';
import { PersonActions, personName } from './PersonActions.tsx';
import { usePeople, type PeopleView } from './usePeople.ts';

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
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const button = (text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text);

function session(): RoomSession {
  const s = { ...emptySession(MATCH), welcome: { seat: 0 } } as unknown as RoomSession;
  return applyMessage(s, {
    type: 'players',
    seats: [
      { seat: 0, userId: 'me', nick: 'Я', tag: 1 },
      { seat: 1, userId: 'u-friend', nick: 'Оля', tag: 42 },
      { seat: 2, userId: 'u-other', nick: null, tag: null },
    ],
  });
}

function Cards({ s, fetchFn }: { s: RoomSession; fetchFn: typeof fetch }) {
  const people: PeopleView = usePeople(s, fetchFn);
  return (
    <>
      {[...people.bySeat.values()].map((p) => (
        <PersonActions
          key={p.seat}
          person={p}
          name={personName(p, String(p.seat + 1))}
          people={people}
          showName
        />
      ))}
    </>
  );
}

describe('players message (issue 110 decision 9)', () => {
  it('keeps the newest list of named seats', () => {
    expect(session().players.map((p) => p.seat)).toEqual([0, 1, 2]);
    expect(emptySession(MATCH).players).toEqual([]);
  });

  it('names a player with the tag, and a 13–17 player by the seat', () => {
    expect(personName({ seat: 1, userId: 'u', nick: 'Оля', tag: 42 }, '2')).toBe('Оля #0042');
    expect(personName({ seat: 2, userId: 'u', nick: null, tag: null }, '3')).toBe('3');
    expect(personName(undefined, '4')).toBe('4');
  });
});

describe('player card actions (issue 110 decisions 5, 9)', () => {
  it('offers «Додати в друзі» to others but not friends, sends it with the match, blocks after a confirmation and reports with the match', async () => {
    const posts: { url: string; body: unknown }[] = [];
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const u = String(url);
      if (init?.method === 'POST') {
        posts.push({ url: u, body: JSON.parse(String(init.body ?? 'null')) });
        return u.endsWith('/api/friends/requests')
          ? Response.json({ ok: 'sent' })
          : Response.json({});
      }
      return Response.json({
        code: 'ABCD',
        tag: 1,
        friends: [
          {
            userId: 'u-friend',
            nick: 'Оля',
            tag: 42,
            since: '2026-12-01',
            status: { kind: 'online' },
          },
        ],
        incoming: [],
      });
    });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Cards s={session()} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const cards = [...host.querySelectorAll('[data-testid="person-actions"]')];
    expect(cards.map((c) => c.getAttribute('data-seat'))).toEqual(['1', '2']);
    // The friend gets no «Додати в друзі»; the 13–17 player is named by the seat.
    expect(cards[0]?.querySelector('[data-testid="add-friend"]')).toBeNull();
    expect(cards[1]?.textContent).toContain('3');

    await act(async () => button('Додати в друзі')?.click());
    await flush();
    expect(posts[0]).toEqual({
      url: expect.stringContaining('/api/friends/requests'),
      body: { source: 'after_game', toUserId: 'u-other', matchId: MATCH },
    });
    expect(host.querySelector('[data-testid="add-friend"]')).toBeNull();
    expect(host.textContent).toContain('Запит надіслано');

    const other = (): Element | undefined =>
      [...host.querySelectorAll('[data-testid="person-actions"]')][1];
    // Menus clarity audit r1 M3: on the results list block and report wait behind «…».
    expect(other()?.querySelector('[data-testid="block"]')).toBeNull();
    expect(other()?.querySelector('[data-testid="report"]')).toBeNull();
    await act(async () =>
      other()?.querySelector<HTMLButtonElement>('[data-testid="person-more"]')?.click(),
    );
    await act(async () =>
      other()?.querySelector<HTMLButtonElement>('[data-testid="block"]')?.click(),
    );
    expect(posts).toHaveLength(1);
    expect(other()?.querySelector('[data-testid="block-confirm"]')).not.toBeNull();
    await act(async () =>
      other()?.querySelector<HTMLButtonElement>('[data-testid="block-confirm"] button')?.click(),
    );
    await flush();
    expect(posts[1]).toEqual({
      url: expect.stringContaining('/api/blocks'),
      body: { userId: 'u-other' },
    });
    expect(other()?.querySelector('[data-testid="block"]')).toBeNull();

    await act(async () =>
      other()?.querySelector<HTMLButtonElement>('[data-testid="report"]')?.click(),
    );
    await flush();
    // Scenario audit r1 group 4 M5: the report waits for a confirmation, as the block does.
    expect(posts).toHaveLength(2);
    expect(other()?.querySelector('[data-testid="report-confirm"]')?.textContent).toContain(
      'Поскаржитися на нік',
    );
    await act(async () =>
      other()?.querySelector<HTMLButtonElement>('[data-testid="report-send"]')?.click(),
    );
    await flush();
    expect(posts[2]).toEqual({
      url: expect.stringContaining('/api/reports'),
      body: { userId: 'u-other', kind: 'nick', matchId: MATCH },
    });
  });

  it('shows nothing and calls nothing while the room named nobody else', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const s = { ...emptySession(MATCH), welcome: { seat: 0 } } as unknown as RoomSession;
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Cards s={s} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(host.querySelector('[data-testid="person-actions"]')).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
