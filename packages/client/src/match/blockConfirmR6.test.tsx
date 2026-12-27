// @vitest-environment jsdom
/**
 * UI re-audit r6 architect M3 (spec §25 З243, D503): an opened block or report confirmation brings its buttons into
 * view (on 360×640 and 844×390 they lay below the card's fold).
 */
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

describe('block and report confirmations scroll into view (r6 M3)', () => {
  it('scrolls the confirm buttons into view when the confirmation opens', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({ code: 'ABCD34', tag: 1, friends: [], incoming: [] }),
    );
    const scrolled: Element[] = [];
    const proto = HTMLElement.prototype as { scrollIntoView?: ((o?: unknown) => void) | undefined };
    const before = proto.scrollIntoView;
    proto.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this);
    };
    try {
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
      await tap('[data-testid="person-more"]');
      await tap('[data-testid="block"]');
      const confirm = card()?.querySelector('[data-testid="block-confirm"]');
      expect(scrolled).toEqual([confirm?.lastElementChild]);
      expect(scrolled[0]?.textContent).toBe('Скасувати');
    } finally {
      proto.scrollIntoView = before;
    }
  });
});
