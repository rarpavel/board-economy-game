// @vitest-environment jsdom
/** Scenario audit r5 g4 L-2: on the desktop row a tap on the name opens the player card, as the avatar does. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = {
  status: 'playing',
  turn: null,
  seats: [
    { seat: 0, cash: 1800, role: 'builder', status: 'active' },
    { seat: 1, cash: 500, role: 'logist', status: 'active' },
  ],
} as unknown as State;

describe('desktop player row: the name opens the card', () => {
  it('a click on the name of another seat opens and closes its card', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PlayerPanel
            state={state}
            you={0}
            holdings={new Map([[1, 3]])}
            onTrade={() => {}}
            onToggleMute={() => {}}
          />
        </I18nProvider>,
      ),
    );
    const other = host.querySelector<HTMLLIElement>('li[data-seat="1"]');
    const nick = other?.querySelector<HTMLElement>('[data-testid="player-nick"]');
    expect(other?.querySelector('[data-testid="player-holdings"]')).toBeNull();
    act(() => nick?.click());
    expect(other?.querySelector('[data-testid="player-holdings"]')?.textContent).toBe("3 об'єкти");
    act(() => nick?.click());
    expect(other?.querySelector('[data-testid="player-holdings"]')).toBeNull();
    // The own row has no card on the desktop: its name opens nothing.
    const own = host.querySelector<HTMLLIElement>('li[data-seat="0"]');
    expect(own?.querySelector('.nick-opens')).toBeNull();
    act(() => root.unmount());
    host.remove();
  });
});
