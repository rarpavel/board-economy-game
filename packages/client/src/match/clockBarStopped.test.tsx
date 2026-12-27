// @vitest-environment jsdom
/** Network audit r4 L6: under «Сервер оновлюється, годинник стоїть» the match clock holds, like the rings. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';
import { ClockBar } from './ClockBar.tsx';
import { ClockStopped } from './clockStopped.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const state = {
  status: 'playing',
  round: 3,
  lastRound: false,
  emergency: false,
  turn: { seat: 0 },
  seats: [{ seat: 0, doublesInTurn: 0 }],
} as unknown as State;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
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

const clock = (): string => host.querySelector('[data-testid="clock"]')?.textContent ?? '';

it.each([
  [false, false],
  [true, true],
])('clock stopped %s → clock held %s', (stopped, held) => {
  // A match id of its own per case: the bar keeps the last shown time per match.
  const session = {
    matchId: `m-${String(stopped)}`,
    timers: { clockMs: 600_000, limitMs: 3_600_000, turnBudgetMs: null },
  } as unknown as RoomSession;
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ClockStopped.Provider value={stopped}>
          <ClockBar session={session} state={state} />
        </ClockStopped.Provider>
      </I18nProvider>,
    ),
  );
  const before = clock();
  expect(before).not.toBe('');
  act(() => vi.advanceTimersByTime(3_000));
  expect(clock() === before).toBe(held);
});

it('back from a stop the clock goes on from where it stood, without the stop', () => {
  const session = {
    matchId: 'm-resume',
    timers: { clockMs: 600_000, limitMs: 3_600_000, turnBudgetMs: null },
  } as unknown as RoomSession;
  const show = (stopped: boolean): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ClockStopped.Provider value={stopped}>
            <ClockBar session={session} state={state} />
          </ClockStopped.Provider>
        </I18nProvider>,
      ),
    );
  show(false);
  show(true);
  const held = clock();
  act(() => vi.advanceTimersByTime(30_000));
  show(false);
  expect(clock()).toBe(held);
  act(() => vi.advanceTimersByTime(2_000));
  expect(clock()).not.toBe(held);
});
