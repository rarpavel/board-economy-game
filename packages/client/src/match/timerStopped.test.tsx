// @vitest-environment jsdom
/** Network audit r3 L3: under «Сервер оновлюється, годинник стоїть» the ring holds its digits. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ClockStopped } from './clockStopped.ts';
import { TimerRing } from './TimerRing.tsx';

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

const digits = (): string => host.querySelector('[data-testid="timer"]')?.textContent ?? '';

it.each([
  [false, false],
  [true, true],
])('clock stopped %s → digits held %s', (stopped, held) => {
  const t0 = performance.now();
  act(() =>
    root.render(
      <ClockStopped.Provider value={stopped}>
        <TimerRing msLeft={20_000} receivedAt={t0} />
      </ClockStopped.Provider>,
    ),
  );
  const before = digits();
  act(() => vi.advanceTimersByTime(3_000));
  expect(digits() === before).toBe(held);
});
