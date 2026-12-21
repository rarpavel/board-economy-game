// @vitest-environment jsdom
/**
 * Round 2 (u3 M4): in the phone frame the doubles in a row are a badge on the clock's corner; the full chip text is
 * still said to the screen reader. Elsewhere the chip stays as it was.
 */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';
import { ClockBar } from './ClockBar.tsx';

const state = {
  status: 'playing',
  round: 3,
  lastRound: false,
  emergency: false,
  turn: { seat: 1 },
  seats: [
    { seat: 0, doublesInTurn: 0 },
    { seat: 1, doublesInTurn: 2 },
  ],
} as unknown as State;
const session = { timers: null } as unknown as RoomSession;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
const render = (ui: ReactElement): HTMLElement => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(ui));
  const el = host.querySelector<HTMLElement>('[data-testid="doubles"]');
  if (el === null) throw new Error('no doubles');
  return el;
};
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

describe('doubles in the clock row', () => {
  it('a badge with the number in the frame, the full line for the screen reader', () => {
    const badge = render(
      <I18nProvider locale="uk">
        <ClockBar session={session} state={state} withRound doublesBadge />
      </I18nProvider>,
    );
    expect(badge.classList.contains('doubles-badge')).toBe(true);
    expect(badge.querySelector('[aria-hidden="true"]:not(svg)')?.textContent).toBe('2');
    expect(badge.querySelector('.visually-hidden')?.textContent).toBe('Дублів поспіль: 2');
  });

  it('the chip elsewhere', () => {
    const chip = render(
      <I18nProvider locale="uk">
        <ClockBar session={session} state={state} withRound />
      </I18nProvider>,
    );
    expect(chip.classList.contains('doubles-badge')).toBe(false);
    expect(chip.textContent).toBe('Дублів поспіль: 2');
  });
});
