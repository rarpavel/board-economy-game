// @vitest-environment jsdom
/** #13 (D141, texts-v1 §5.6): no line while the spare die is unknown; «Кубик сусіда: n · +n клітинки» once it is. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { CardPanel, withSpareDie, type DrawnCard } from './CardPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  deck: [{ id: '13', scope: 'personal', effect: { type: 'extraDie' } }],
} as unknown as Config;
const state = { cardChoice: null, globalEvent: null, round: 1, seq: 1 } as unknown as State;
const session = {
  ...emptySession('m'),
  welcome: { config, seat: 0 },
  state,
} as unknown as RoomSession;

describe('card #13: the spare die line', () => {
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

  const effect = (drawn: DrawnCard, locale: 'uk' | 'en' = 'uk'): string | null => {
    act(() =>
      root.render(
        <I18nProvider locale={locale}>
          <CardPanel session={session} send={() => {}} drawn={drawn} />
        </I18nProvider>,
      ),
    );
    expect(host.querySelector('[data-testid="event-card"]')).not.toBeNull();
    return host.querySelector('.effect')?.textContent ?? null;
  };

  it('shows the die only after the move', () => {
    expect(effect({ card: '13', seat: 0, round: 1 })).toBeNull();
    expect(effect({ card: '13', seat: 0, round: 1, die: 4 })).toBe('Кубик сусіда: 4 · +4 клітинки');
    expect(effect({ card: '13', seat: 0, round: 1, die: 5 })).toBe('Кубик сусіда: 5 · +5 клітинок');
    expect(effect({ card: '13', seat: 0, round: 1, die: 1 }, 'en')).toBe(
      "Neighbour's die: 1 · +1 space",
    );
  });
});

describe('withSpareDie', () => {
  const cfg = {
    deck: [
      { id: '13', scope: 'personal', effect: { type: 'extraDie' } },
      { id: '3', scope: 'personal', effect: { type: 'shift', steps: 3 } },
    ],
  } as unknown as Config;
  const d: DrawnCard = { seq: 7, card: '13', seat: 1, round: 2 };

  it('takes the first move of the drawing seat after #13, and only that', () => {
    const got = withSpareDie(d, 7, 1, 4, cfg);
    expect(got).toEqual({ ...d, die: 4 });
    expect(withSpareDie(got, 7, 1, 6, cfg)).toBe(got);
    expect(withSpareDie(d, 7, 0, 4, cfg)).toBe(d);
    // A later turn's roll (the queue jumped past the card's own move) is not the spare die.
    expect(withSpareDie(d, 9, 1, 5, cfg)).toBe(d);
    const other: DrawnCard = { seq: 7, card: '3', seat: 1, round: 2 };
    expect(withSpareDie(other, 7, 1, 3, cfg)).toBe(other);
    expect(withSpareDie(null, 7, 1, 3, cfg)).toBeNull();
  });
});
