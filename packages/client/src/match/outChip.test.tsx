// @vitest-environment jsdom
/**
 * Postponed Low (scenario audit r5 group 2 L-14, spec §25 З422): a seat out of the game (surrendered or bankrupt)
 * reads «поза грою» on its chip, not only a zero. It is not an «away» mark: nobody waits for it.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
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

it('marks surrendered and bankrupt seats «поза грою», not the active ones or me', () => {
  const state = {
    status: 'playing',
    turn: { seat: 1 },
    seats: [
      { seat: 0, cash: 0, role: null, status: 'surrendered' },
      { seat: 1, cash: 300, role: null, status: 'active' },
      { seat: 2, cash: 0, role: null, status: 'surrendered' },
      { seat: 3, cash: 0, role: null, status: 'bankrupt' },
    ],
  } as unknown as State;
  const presence = new Map<number, SeatPresence>(
    [0, 1, 2, 3].map((seat) => [seat, { seat, control: 'human', connected: true } as SeatPresence]),
  );
  for (const compact of [true, false]) {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PlayerPanel state={state} you={0} presence={presence} compact={compact} />
        </I18nProvider>,
      ),
    );
    const out = (seat: number): string | null =>
      host.querySelector(`[data-seat="${seat}"] [data-testid="out"]`)?.textContent ?? null;
    expect(out(0)).toBeNull();
    expect(out(1)).toBeNull();
    expect(out(2)).toBe('поза грою');
    expect(out(3)).toBe('поза грою');
    expect(host.querySelector('[data-seat="2"] [data-testid="away"]')).toBeNull();
  }
});
