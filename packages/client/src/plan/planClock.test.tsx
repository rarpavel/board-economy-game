// @vitest-environment jsdom
/**
 * Backlog D04 (scenario audit r5 group 3 L-8, spec §25 З571): the screen reader's clock in «План» ran on without the
 * pill's 12 s bound while someone thought long, so it said 1:39 beside 0:44. Both show one clock.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ClockBar } from '../match/ClockBar.tsx';
import type { RoomSession } from '../net/session.ts';
import { PlanLayer } from './PlanLayer.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('a long thought leaves «План» and the pill on the same clock', () => {
  let clock = 0;
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  const config = { board: [{ kind: 'start' }], groups: {} } as unknown as Config;
  const state = {
    status: 'playing',
    round: 1,
    lastRound: false,
    emergency: false,
    globalEvent: null,
    turn: { seat: 0 },
    seats: [{ seat: 0, cash: 900, role: null, status: 'active', position: 0, doublesInTurn: 0 }],
    cells: [{ index: 0, owner: null, level: 0, mortgage: null }],
  } as unknown as State;
  const timers = {
    type: 'timers',
    seq: 1,
    clockMs: 32_000,
    limitMs: 40 * 60_000,
    deadlines: [],
  } as unknown as RoomSession['timers'];
  const session = { matchId: 'd04', timers } as unknown as RoomSession;
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ClockBar session={session} state={state} />
        <PlanLayer
          state={state}
          config={config}
          you={null}
          timers={timers}
          matchId="d04"
          zapas={new Map()}
          skin={null}
          journal={[]}
        />
      </I18nProvider>,
    ),
  );
  clock = 67_000;
  act(() => vi.advanceTimersByTime(67_000));
  const pill = host.querySelector('[data-testid=clock]')?.textContent;
  expect(pill).toContain('0:44');
  expect(host.querySelector('[data-testid=plan] li')?.textContent).toBe(pill);
  act(() => root.unmount());
});
