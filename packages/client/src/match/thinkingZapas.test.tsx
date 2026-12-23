// @vitest-environment jsdom
/**
 * Scenario audit r2 group 2 H-1: a person who thinks past the turn's time spends «Запас»; the others see «думає · 6:12»
 * on that seat's chip, the phone's compact chip too, so the wait does not look like a frozen game.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';
import { PlayerPanel } from './PlayerPanel.tsx';
import type { SeatPresence } from './presence.ts';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const state = {
  status: 'playing',
  turn: { seat: 1 },
  seats: [0, 1, 2].map((seat) => ({ seat, cash: 300, role: null, status: 'active' })),
} as unknown as State;
const presence = new Map<number, SeatPresence>([
  [0, { seat: 0, control: 'human', connected: true } as SeatPresence],
  [1, { seat: 1, control: 'human', connected: true } as SeatPresence],
  [2, { seat: 2, control: 'bot', connected: true } as SeatPresence],
]);
const pools = new Map([
  [0, 400_000],
  [1, 400_000],
  [2, 400_000],
]);
const run = (seat: number, inMs: number): RoomSession['zapasRun'] =>
  ({ type: 'zapasRun', seq: 5, seat, inMs }) as RoomSession['zapasRun'];

function render(compact: boolean, zapasRun: RoomSession['zapasRun']): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <PlayerPanel
          state={state}
          you={0}
          presence={presence}
          thinking={1}
          zapas={pools}
          zapasRun={zapasRun}
          compact={compact}
        />
      </I18nProvider>,
    ),
  );
}
const thinking = (seat: number): string | null =>
  host.querySelector(`[data-seat="${seat}"] [data-testid="thinking"]`)?.textContent ?? null;

describe('«Запас» of the person whose turn it is', () => {
  it.each([true, false])('shows «думає · time» once it runs (compact %s)', (compact) => {
    render(compact, run(1, 2_000));
    // The turn's own time still goes: no «думає» for a person yet.
    expect(thinking(1)).toBeNull();
    act(() => vi.advanceTimersByTime(5_000));
    expect(thinking(1)).toBe('думає · 6:37');
    expect(host.querySelector('[data-seat="1"]')?.getAttribute('data-thinking')).toBe('true');
  });

  it('a bot keeps «думає…»; offline and the substitute say why instead', () => {
    const others = (control: SeatPresence['control'], connected: boolean): void => {
      presence.set(1, { seat: 1, control, connected } as SeatPresence);
      render(true, run(1, 0));
      act(() => vi.advanceTimersByTime(3_000));
    };
    others('bot', true);
    expect(thinking(1)).toBe('думає…');
    others('human', false);
    expect(thinking(1)).toBeNull();
    expect(host.querySelector('[data-seat="1"] [data-testid="away"]')?.textContent).toBe(
      "без зв'язку",
    );
    others('substitute', false);
    expect(thinking(1)).toBeNull();
    expect(host.querySelector('[data-seat="1"] [data-testid="away"]')?.textContent).toBe(
      'грає бот',
    );
    presence.set(1, { seat: 1, control: 'human', connected: true } as SeatPresence);
  });

  it('gone once «Запас» runs out', () => {
    render(true, run(1, 0));
    act(() => vi.advanceTimersByTime(401_000));
    expect(thinking(1)).toBeNull();
  });

  it('nothing while nobody spends «Запас», and never for the viewer', () => {
    render(true, null);
    expect(thinking(1)).toBeNull();
    render(true, run(0, 0));
    act(() => vi.advanceTimersByTime(5_000));
    expect(thinking(0)).toBeNull();
  });
});
