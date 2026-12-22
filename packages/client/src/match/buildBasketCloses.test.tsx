// @vitest-environment jsdom
/**
 * Re-audit r5 i2 L2 (helpers as in buildCloses.test.tsx). Re-audit r4 i2 M1, u4 M2: on a phone «Моє майно» lies over the island, and the buildings grew under it. «Збудувати»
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

function rerender(
  session: RoomSession,
  onBuild: () => void,
  sent: ClientIntent[],
  closeBasket = false,
): void {
  root.render(
    <I18nProvider locale="uk">
      <ManagePanel
        session={session}
        send={(a) => sent.push(a)}
        onLeave={() => {}}
        onBuild={onBuild}
        closeBasketAfterBuild={closeBasket}
      />
    </I18nProvider>,
  );
}

function render(onBuild: () => void, sent: ClientIntent[], closeBasket = false): void {
  act(() => rerender(base, onBuild, sent, closeBasket));
}
const confirm = (): HTMLButtonElement | undefined =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === 'Збудувати',
  );

// Group A = cells 1, 3, 4 (engine config, spec §2). On a phone the sheet goes away after «Збудувати»; the basket goes
// with it, so the board does not keep the gold build outlines with nothing on screen that owns them.
describe('the basket after a build', () => {
  it('closes when the panel goes out of sight (phone)', () => {
    const sent: ClientIntent[] = [];
    render(() => {}, sent, true);
    act(() => requestHintAction({ kind: 'build', cell: 3 }));
    act(() => confirm()?.click());
    expect(confirm()).toBeDefined();
    act(() => rerender(withLevel(base, 3), () => {}, sent, true));
    expect(confirm()).toBeUndefined();
  });

  it('stays open where the panel stays in view (desktop)', () => {
    const sent: ClientIntent[] = [];
    render(() => {}, sent);
    act(() => requestHintAction({ kind: 'build', cell: 3 }));
    act(() => confirm()?.click());
    act(() => rerender(withLevel(base, 3), () => {}, sent));
    expect(confirm()).toBeDefined();
  });
});
