// @vitest-environment jsdom
/**
 * Scenario audit r1 group 4 H2: once the call window closed the bot card's «Покликати друга» became «Реванш разом» with no word why.
 * The card now says the seat can no longer go to a friend and that the rematch is the way in.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';
import type { SeatPresence } from './presence.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = {
  status: 'playing',
  turn: null,
  seats: [
    { seat: 0, cash: 1800, role: 'builder', status: 'active' },
    { seat: 1, cash: 500, role: null, status: 'active' },
  ],
} as unknown as State;
const presence = new Map([
  [0, { seat: 0, control: 'human', connected: true } as unknown as SeatPresence],
  [1, { seat: 1, control: 'bot', connected: true } as unknown as SeatPresence],
]);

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

it('a bot card with «Реванш разом» says why the seat can no longer go to a friend', () => {
  const onRematchTogether = vi.fn();
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <PlayerPanel
          state={state}
          you={0}
          compact
          presence={presence}
          onRematchTogether={onRematchTogether}
        />
      </I18nProvider>,
    ),
  );
  const bot = host.querySelector<HTMLLIElement>('li[data-seat="1"]');
  act(() => bot?.querySelector<HTMLButtonElement>('.avatar-menu')?.click());
  expect(bot?.querySelector('.call-friend-note')?.textContent).toBe(
    'Половина часу партії минула: місце бота вже не віддати. Друг може зіграти з тобою в реванші',
  );
  act(() => bot?.querySelector<HTMLButtonElement>('[data-testid="rematch-together"]')?.click());
  expect(onRematchTogether).toHaveBeenCalledOnce();
});
