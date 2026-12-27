// @vitest-environment jsdom
/** Scenario audit r3 g4 L-2: the card of a person who asked for friendship says «Прийняти», as the hint promises. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PersonActions } from './PersonActions.tsx';
import type { PeopleView, Person } from './usePeople.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const zoya: Person = { seat: 1, userId: 'u-zoya', nick: 'Зоя', tag: 1234 };

function people(asked: boolean): PeopleView {
  return {
    bySeat: new Map([[1, zoya]]),
    canAdd: () => true,
    blocked: () => false,
    withFriend: false,
    note: () => null,
    busy: false,
    add: vi.fn(() => Promise.resolve()),
    block: () => Promise.resolve(true),
    report: () => Promise.resolve(true),
    unblock: () => Promise.resolve(true),
    incomingSeats: asked ? [{ seat: 1, userId: 'u-zoya' }] : [],
  };
}

describe('player card friend button', () => {
  for (const [locale, accept, add] of [
    ['uk', 'Прийняти', 'Додати в друзі'],
    ['en', 'Accept', 'Add friend'],
  ] as const)
    it(`«${accept}» for a person who asked, «${add}» otherwise`, () => {
      const view = people(true);
      act(() =>
        root.render(
          <I18nProvider locale={locale}>
            <PersonActions person={zoya} name="Зоя" people={view} />
          </I18nProvider>,
        ),
      );
      const button = host.querySelector<HTMLButtonElement>('[data-testid=add-friend]');
      expect(button?.textContent).toBe(accept);
      act(() => button?.click());
      expect(view.add).toHaveBeenCalledWith('u-zoya');
      act(() =>
        root.render(
          <I18nProvider locale={locale}>
            <PersonActions person={zoya} name="Зоя" people={people(false)} />
          </I18nProvider>,
        ),
      );
      expect(host.querySelector('[data-testid=add-friend]')?.textContent).toBe(add);
    });
});
