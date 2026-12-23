// @vitest-environment jsdom
/**
 * Scenario audit r2 group 4 L-3: the clock stepped back (1:04 → 0:55) while someone thought long. The room's clock
 * stops after 12 s of a decision (D45) and the screen runs on; a later, lower value must hold the shown one. Every
 * room message makes a new session object, so the held value is kept per match, not per object.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';
import { ClockBar } from './ClockBar.tsx';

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
/** The shown clock is kept per match id across mounts, so each test plays its own matches. */
let test = 0;
const id = (m: string): string => `${m}-${test}`;
beforeEach(() => {
  test += 1;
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
const render = (s: RoomSession): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ClockBar session={s} state={state} withRound />
      </I18nProvider>,
    ),
  );
const shown = (): string => host.querySelector('[data-testid=clock]')?.textContent ?? '';
const tick = (ms: number): void => {
  clock += ms;
  act(() => vi.advanceTimersByTime(ms));
};

describe('the match clock never steps back', () => {
  it('holds the shown value when the next message carries a lower one', () => {
    render(session(id('m1'), 1, 52_000));
    tick(12_000);
    expect(shown()).toContain('1:04');
    // Another message (a reaction, presence) is a new session object; the room's clock stayed at 0:52.
    render(session(id('m1'), 2, 52_000));
    tick(1_000);
    expect(shown()).toContain('1:04');
    expect(shown()).not.toContain('0:5');
  });

  it('a frozen clock does not run on again with every message (1:04 → 0:55)', () => {
    const seen: string[] = [];
    const look = (): void => {
      seen.push(/\d+:\d\d/.exec(shown().replace(/^Раунд \d+/, ''))?.[0] ?? '');
    };
    render(session(id('m1'), 1, 52_000));
    tick(12_000);
    look();
    // The room's clock stays at 0:52 while the player thinks; other `timers` messages keep coming (deadlines).
    for (let seq = 2; seq < 5; seq += 1) {
      tick(15_000);
      render(session(id('m1'), seq, 52_000));
      tick(12_000);
      look();
    }
    // The decision is made; the room's clock moves on.
    render(session(id('m1'), 5, 55_000));
    tick(1_000);
    look();
    expect(seen.slice(0, 4)).toEqual(['1:04', '1:04', '1:04', '1:04']);
    expect((seen[4] ?? '') >= '1:04').toBe(true);
  });

  it('a new value is not run on with the time of the previous one', () => {
    render(session(id('m1'), 1, 100_000));
    tick(8_000);
    expect(shown()).toContain('1:48');
    render(session(id('m1'), 2, 108_000));
    expect(shown()).toContain('1:48');
    tick(1_000);
    expect(shown()).toContain('1:49');
  });

  it('a rejoin (the session briefly without timers) does not step back', () => {
    render(session(id('m1'), 1, 52_000));
    tick(12_000);
    expect(shown()).toContain('1:04');
    render({ matchId: id('m1'), timers: null } as unknown as RoomSession);
    render(session(id('m1'), 1, 55_000));
    tick(1_000);
    expect(shown()).toContain('1:04');
  });

  it('the clock bar mounted again (another layout) does not step back', () => {
    render(session(id('m1'), 1, 52_000));
    tick(12_000);
    expect(shown()).toContain('1:04');
    act(() => root.unmount());
    root = createRoot(host);
    render(session(id('m1'), 2, 55_000));
    tick(1_000);
    expect(shown()).toContain('1:04');
  });

  it('a rematch starts from its own clock', () => {
    render(session(id('m1'), 1, 600_000));
    tick(1_000);
    render(session(id('m2'), 1, 0));
    tick(1_000);
    expect(shown()).toContain('0:01');
  });
});
