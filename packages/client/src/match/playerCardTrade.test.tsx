// @vitest-environment jsdom
/** Round-2 audit (u2 L6, u4 M5): the card of another player says what they own and opens a trade with them. */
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

describe('player card: holdings and trade', () => {
  it('shows the count and a «Обмін» that asks for a draft to that seat', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const asked: number[] = [];
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PlayerPanel
            state={state}
            you={0}
            compact
            holdings={new Map([[1, 3]])}
            onTrade={(seat) => asked.push(seat)}
          />
        </I18nProvider>,
      ),
    );
    const other = host.querySelector<HTMLLIElement>('li[data-seat="1"]');
    act(() => other?.querySelector<HTMLButtonElement>('.avatar-menu')?.click());
    expect(other?.querySelector('[data-testid="player-holdings"]')?.textContent).toBe("3 об'єкти");
    act(() => other?.querySelector<HTMLButtonElement>('[data-testid="player-trade"]')?.click());
    expect(asked).toEqual([1]);
    expect(other?.dataset['open']).toBeUndefined();
    // The own card has neither.
    const own = host.querySelector<HTMLLIElement>('li[data-seat="0"]');
    act(() => own?.querySelector<HTMLButtonElement>('.avatar-menu')?.click());
    expect(own?.querySelector('[data-testid="player-holdings"]')).toBeNull();
    expect(own?.querySelector('[data-testid="player-trade"]')).toBeNull();
    act(() => root.unmount());
    host.remove();
  });
});
