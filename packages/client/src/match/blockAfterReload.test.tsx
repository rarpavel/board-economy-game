// @vitest-environment jsdom
/** Safety audit r3 L3 (D433): a block from before a reload still holds in the match after it. */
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

describe('a block survives a reload (L3)', () => {
  it('the server’s blocked list marks the player blocked when the match opens', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({
        code: 'ABCD34',
        tag: 1,
        friends: [],
        incoming: [],
        blocked: [{ userId: 'u-friend', nick: 'Оля', tag: 42 }],
      }),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Cards s={session()} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const cards = [...host.querySelectorAll('[data-testid="person-actions"]')];
    for (const c of cards)
      await act(async () =>
        c.querySelector<HTMLButtonElement>('[data-testid="person-more"]')?.click(),
      );
    await flush();
    expect(cards[0]?.querySelector('[data-testid="unblock"]')?.textContent).toBe('Розблокувати');
    expect(cards[1]?.querySelector('[data-testid="unblock"]')).toBeNull();
  });
});
