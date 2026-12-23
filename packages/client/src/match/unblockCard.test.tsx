// @vitest-environment jsdom
/** Scenario audit r1 group 4 M6: a player blocked from the match card can be unblocked there; nothing said where before. */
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

describe('«Розблокувати» in the player card (M6)', () => {
  it('after a block the card offers «Розблокувати»; it sends DELETE and brings «Заблокувати» back', async () => {
    const calls: { method: string; url: string; body: unknown }[] = [];
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const method = init?.method ?? 'GET';
      if (method !== 'GET')
        calls.push({ method, url: String(url), body: JSON.parse(String(init?.body ?? 'null')) });
      return method === 'GET'
        ? Response.json({ code: 'ABCD34', tag: 1, friends: [], incoming: [] })
        : new Response(null, { status: 200 });
    });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Cards s={session()} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const card = (): Element | undefined =>
      [...host.querySelectorAll('[data-testid="person-actions"]')][0];
    const tap = async (sel: string): Promise<void> => {
      await act(async () => card()?.querySelector<HTMLButtonElement>(sel)?.click());
      await flush();
    };
    expect(card()?.querySelector('[data-testid="unblock"]')).toBeNull();
    // Menus clarity audit r1 M3: with the name shown (results), block and report wait behind «…».
    await tap('[data-testid="person-more"]');
    await tap('[data-testid="block"]');
    await tap('[data-testid="block-confirm"] button');
    expect(card()?.querySelector('[data-testid="block"]')).toBeNull();
    expect(card()?.querySelector('[data-testid="unblock"]')?.textContent).toBe('Розблокувати');
    await tap('[data-testid="unblock"]');
    expect(calls.at(-1)).toEqual({
      method: 'DELETE',
      url: expect.stringContaining('/api/blocks'),
      body: { userId: 'u-friend' },
    });
    expect(card()?.querySelector('[data-testid="unblock"]')).toBeNull();
    expect(card()?.querySelector('[data-testid="block"]')).not.toBeNull();
    expect(card()?.textContent).toContain('Розблоковано. Дружба сама не повернеться');
  });
});
