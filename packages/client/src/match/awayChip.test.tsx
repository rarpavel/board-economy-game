// @vitest-environment jsdom
/** Scenario audit r1 group 3 M2: the others read on the chip why a seat waits: away, or the substitute plays it. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';
import type { SeatPresence } from './presence.ts';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('away and substitute on the chip', () => {
  it('offline for a person away, «грає бот» for the substitute, nothing for the viewer or bots', () => {
    const state = {
      status: 'playing',
      turn: { seat: 1 },
      seats: [0, 1, 2, 3].map((seat) => ({ seat, cash: 300, role: null, status: 'active' })),
    } as unknown as State;
    const presence = new Map<number, SeatPresence>([
      [0, { seat: 0, control: 'human', connected: false } as SeatPresence],
      [1, { seat: 1, control: 'human', connected: false } as SeatPresence],
      [2, { seat: 2, control: 'substitute', connected: false } as SeatPresence],
      [3, { seat: 3, control: 'bot', connected: true } as SeatPresence],
    ]);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PlayerPanel state={state} you={0} presence={presence} thinking={2} />
        </I18nProvider>,
      ),
    );
    const away = (seat: number): string | null =>
      host.querySelector(`[data-seat="${seat}"] [data-testid="away"]`)?.textContent ?? null;
    expect(away(0)).toBeNull();
    expect(away(1)).toBe("без зв'язку");
    expect(away(2)).toBe('грає бот');
    expect(away(3)).toBeNull();
    // The substitute's turn says who plays rather than «думає…».
    expect(host.querySelector('[data-seat="2"] [data-testid="thinking"]')).toBeNull();
  });
});
