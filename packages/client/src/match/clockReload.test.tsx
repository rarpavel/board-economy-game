// @vitest-environment jsdom
/**
 * Backlog D07 (spec §25 З453): after a reload the match clock stepped back from what the tab had shown (0:31 → 0:23)
 * to the room's last value, then ran forward again. The tab keeps the shown value over a reload (sessionStorage); a
 * new module (the reloaded page) holds it within the usual 12 s bound, and another match starts from its own value.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = {
  status: 'playing',
  round: 1,
  lastRound: false,
  emergency: false,
  turn: { seat: 0 },
  seats: [{ seat: 0, doublesInTurn: 0 }],
} as unknown as State;
const session = (matchId: string, seq: number, clockMs: number): RoomSession =>
  ({
    matchId,
    timers: { type: 'timers', seq, clockMs, limitMs: 40 * 60_000, deadlines: [] },
  }) as unknown as RoomSession;

let host: HTMLDivElement;
let root: Root;
let clock = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** A fresh copy of the bar's module, as after a page reload (memory gone, the tab's storage kept). */
async function freshBar(): Promise<typeof import('./ClockBar.tsx').ClockBar> {
  vi.resetModules();
  return (await import('./ClockBar.tsx')).ClockBar;
}

type Bar = Awaited<ReturnType<typeof freshBar>>;
const render = (Bar: Bar, s: RoomSession): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Bar session={s} state={state} withRound />
      </I18nProvider>,
    ),
  );
const shown = (): string =>
  /\d+:\d\d/.exec(
    (host.querySelector('[data-testid=clock]')?.textContent ?? '').replace(/^Раунд \d+/, ''),
  )?.[0] ?? '';
const tick = (ms: number): void => {
  clock += ms;
  act(() => vi.advanceTimersByTime(ms));
};

describe('the match clock over a reload (backlog D07)', () => {
  it('holds what the tab showed before the reload instead of stepping back', async () => {
    const before = await freshBar();
    render(before, session('d07-a', 1, 23_000));
    tick(8_000);
    expect(shown()).toBe('0:31');
    act(() => root.unmount());
    root = createRoot(host);
    clock += 2_000;
    const after = await freshBar();
    // The room's last value is still 0:23 (the turn's decision time is counted when it ends).
    render(after, session('d07-a', 2, 23_000));
    expect(shown()).toBe('0:31');
    tick(1_000);
    expect(shown()).toBe('0:31');
  });

  it('another match starts from its own value', async () => {
    const before = await freshBar();
    render(before, session('d07-b', 1, 40_000));
    tick(5_000);
    expect(shown()).toBe('0:45');
    act(() => root.unmount());
    root = createRoot(host);
    const after = await freshBar();
    render(after, session('d07-c', 1, 3_000));
    expect(shown()).toBe('0:03');
  });
});
