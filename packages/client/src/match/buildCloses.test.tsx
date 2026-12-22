// @vitest-environment jsdom
/**
 * Re-audit r4 i2 M1, u4 M2: on a phone «Моє майно» lies over the island, and the buildings grew under it. «Збудувати»
 * now tells the screen (`onBuild`) once the room has built the basket, and the screen puts the sheet away so the
 * camera's move to the new level is seen. A rejected or empty basket tells nothing: the sheet keeps its hint.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { ClientIntent } from '@rollisle/protocol';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { requestHintAction } from './hintAction.ts';
import { ManagePanel } from './ManagePanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function apply(s: MatchState | null, a: Omit<Action, 'seq'>): MatchState {
  const r = reduce(s as MatchState, { ...a, seq: (s?.seq ?? 0) + 1 } as Action);
  if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
  return r.state;
}

/** A 3-seat match after the role pick, seat 0 to move, with `owners` (cell → seat) set. */
function started(owners: Readonly<Record<number, SeatId>>): MatchState {
  const config = createRulesetConfig(40, 3);
  let s = apply(null, {
    type: 'SYS_START',
    by: 'system',
    config,
    settings: {
      turnTimerSec: 30,
      reserveSec: 60,
      matchLimitMin: 40,
      auctionSec: 10,
      rolePickSec: 10,
      tradeTtlSec: 30,
      tradeCooldownSec: 20,
      debtTimerSec: 45,
      matchClockStepCapSec: 12,
      firstAuctionSec: 10,
    },
    seatOrder: ['p0', 'p1', 'p2'],
    deckOrder: config.deck.map((c) => c.id),
    globalMiniOrder: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
  } as Omit<Action, 'seq'>);
  const offers = {
    0: ['logist', 'auctioneer'],
    1: ['traveler', 'auctioneer'],
    2: ['financier', 'auctioneer'],
  };
  s = apply(s, { type: 'SYS_ROLE_OFFERS', by: 'system', offers } as Omit<Action, 'seq'>);
  s = apply(s, {
    type: 'SYS_ROLE_RESOLVE',
    by: 'system',
    randomPicks: { 0: 'logist', 1: 'traveler', 2: 'financier' },
    freeOrder: ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'],
  } as Omit<Action, 'seq'>);
  return {
    ...s,
    cells: s.cells.map((c) =>
      owners[c.index] === undefined ? c : { ...c, owner: owners[c.index] as SeatId },
    ),
  };
}

function sessionOf(s: MatchState): RoomSession {
  const base = emptySession('m');
  return {
    ...base,
    welcome: { seat: 0, config: s.config as unknown as Config },
    state: project(s, { kind: 'seat', seat: 0 }) as unknown as State,
  } as unknown as RoomSession;
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const base = sessionOf(started({ 1: 0, 3: 0, 4: 0 }));

/** The session after the room put a level on `cell` (a newer state). */
function withLevel(session: RoomSession, cell: number): RoomSession {
  const st = session.state as State;
  return {
    ...session,
    state: {
      ...st,
      seq: st.seq + 1,
      cells: st.cells.map((c, i) => (i === cell ? { ...c, level: 1 } : c)),
    },
  } as unknown as RoomSession;
}

function rerender(session: RoomSession, onBuild: () => void, sent: ClientIntent[]): void {
  root.render(
    <I18nProvider locale="uk">
      <ManagePanel
        session={session}
        send={(a) => sent.push(a)}
        onLeave={() => {}}
        onBuild={onBuild}
      />
    </I18nProvider>,
  );
}

function render(onBuild: () => void, sent: ClientIntent[]): void {
  act(() => rerender(base, onBuild, sent));
}
const confirm = (): HTMLButtonElement | undefined =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === 'Збудувати',
  );

// Group A = cells 1, 3, 4 (engine config, spec §2).
describe('«Збудувати» tells the screen', () => {
  it('once the basket is sent', () => {
    let built = 0;
    const sent: ClientIntent[] = [];
    render(() => built++, sent);
    act(() => requestHintAction({ kind: 'build', cell: 3 }));
    act(() => confirm()?.click());
    expect(sent).toEqual([{ type: 'BUILD_BASKET', cells: [3] }]);
    expect(built).toBe(0);
    // The room builds it: the next state has the level.
    act(() => rerender(withLevel(base, 3), () => built++, sent));
    expect(built).toBe(1);
  });

  it('not when the room rejects the basket', () => {
    let built = 0;
    render(() => built++, []);
    act(() => requestHintAction({ kind: 'build', cell: 3 }));
    act(() => confirm()?.click());
    act(() =>
      rerender(
        { ...base, lastRejection: { seq: 1, reason: 'cash' } } as unknown as RoomSession,
        () => built++,
        [],
      ),
    );
    act(() => rerender(withLevel(base, 4), () => built++, []));
    expect(built).toBe(0);
  });

  it('not for an empty basket', () => {
    let built = 0;
    render(() => built++, []);
    act(() => requestHintAction({ kind: 'build', cell: 3 }));
    // The level taken out of the basket again: nothing to build.
    act(() =>
      host
        .querySelector<HTMLButtonElement>(
          '[data-testid="basket"] button[data-cell="3"][aria-pressed="true"]',
        )
        ?.click(),
    );
    act(() => confirm()?.click());
    expect(built).toBe(0);
  });
});
