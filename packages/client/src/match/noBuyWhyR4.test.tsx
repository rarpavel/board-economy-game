// @vitest-environment jsdom
/**
 * Clarity audit r4 M11 (spec §25 З238, D498): «Не купувати» does not skip the cell, it starts an auction, and the buy
 * card says so in a line that is also the button's description.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { ActionBar } from './ActionBar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Seat 1 on its own turn, standing on a free property it can afford. */
const session: RoomSession = {
  ...emptySession('m'),
  welcome: {
    seat: 1,
    config: {
      board: [{ kind: 'start' }, { kind: 'property', group: 'A', indexInGroup: 0 }],
      groups: { A: { price: 60, baseRent: 2, levelPrice: 50 } },
      infra: { price: 200, rentByCount: [25, 50, 100, 200] },
      levelRentMultipliers: [5, 15, 45],
    },
  },
  state: {
    seq: 5,
    status: 'playing',
    round: 2,
    turn: { seat: 1, phase: 'awaitBuy', pendingExtraRoll: false, rollsThisTurn: 1, turnId: 3 },
    interrupts: [],
    cardChoice: null,
    seats: [{ seat: 1, cash: 1000, position: 1, jail: null }],
    cells: [{ owner: null }, { owner: null }],
  },
} as unknown as RoomSession;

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

describe('clarity audit r4 M11: «Не купувати» names the auction', () => {
  it('shows the auction line and makes it the button description', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ActionBar session={session} send={() => {}} />
        </I18nProvider>,
      ),
    );
    const why = host.querySelector('[data-testid="no-buy-why"]');
    expect(why?.textContent).toBe('Тоді клітинка піде на аукціон');
    const decline = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Не купувати'),
    );
    expect(decline?.getAttribute('aria-describedby')).toBe(why?.id);
  });
});
