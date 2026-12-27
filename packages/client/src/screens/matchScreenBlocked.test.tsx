// @vitest-environment jsdom
/**
 * Tech-lead re-audit r2 M4: MatchScreen hands its blocked-player check to the trade panel (D324). TradePanel's own
 * test feeds the check in by hand, so this one renders the screen: an offer from a player blocked here is rejected
 * without its card, and an offer from another player still shows.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { ClientIntent } from '@rollisle/protocol';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import type { PeopleView } from '../match/usePeople.ts';
import { MatchScreen } from './MatchScreen.tsx';

// The board needs WebGL and the skin a server; neither takes part in trades.
vi.mock('../board/BoardCanvas.tsx', () => ({ BoardCanvas: () => null }));
vi.mock(import('../skin/loadSkin.ts'), async (original) => ({
  ...(await original()),
  loadSkin: () => new Promise(() => {}),
}));
// Seat 1 is a person this viewer blocked during the match, seat 2 another person.
vi.mock(import('../match/usePeople.ts'), async (original) => {
  const bySeat = new Map([
    [1, { seat: 1, userId: 'u-blocked', nick: 'Блок', tag: 1 }],
    [2, { seat: 2, userId: 'u-other', nick: 'Інший', tag: 2 }],
  ]);
  const people: PeopleView = {
    bySeat,
    canAdd: () => false,
    blocked: (userId) => userId === 'u-blocked',
    withFriend: false,
    note: () => null,
    busy: false,
    add: async () => {},
    block: async () => true,
    report: async () => true,
    unblock: async () => true,
    incomingSeats: [],
  };
  return { ...(await original()), usePeople: () => people };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout: the frame's size watchers see nothing, which this test does not need.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  },
);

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
  s = apply(s, {
    type: 'SYS_ROLE_OFFERS',
    by: 'system',
    offers: {
      0: ['logist', 'auctioneer'],
      1: ['traveler', 'auctioneer'],
      2: ['financier', 'auctioneer'],
    },
  } as Omit<Action, 'seq'>);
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

/** Seat `from` offers its cell `cell` to seat 0 for 100. */
function offered(s: MatchState, from: SeatId, cell: number): MatchState {
  return apply(s, {
    by: from,
    type: 'TRADE_OFFER',
    to: 0,
    give: { cells: [cell], cash: 0, jailPass: 0 },
    get: { cells: [], cash: 100, jailPass: 0 },
  } as unknown as Omit<Action, 'seq'>);
}

function sessionOf(s: MatchState): RoomSession {
  return {
    ...emptySession('m'),
    welcome: { seat: 0, config: s.config as unknown as Config },
    state: project(s, { kind: 'seat', seat: 0 }) as unknown as State,
  } as unknown as RoomSession;
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('rejects the offer of a blocked player without its card; another player’s offer shows', () => {
  let s = started({ 3: 1 as SeatId, 1: 2 as SeatId });
  s = offered(s, 1 as SeatId, 3);
  s = offered(s, 2 as SeatId, 1);
  const sent: ClientIntent[] = [];
  const session = sessionOf(s);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <MatchScreen
          session={session}
          feed={() => () => {}}
          send={(a) => sent.push(a)}
          onImBack={() => {}}
          onLeave={() => {}}
        />
      </I18nProvider>,
    ),
  );
  const fromBlocked = Object.values(s.trades).find((o) => o.from === 1);
  expect(sent.filter((a) => a.type === 'TRADE_REJECT')).toEqual([
    { type: 'TRADE_REJECT', offerId: fromBlocked?.id },
  ]);
  expect(host.querySelectorAll('[data-testid="trade-incoming"]')).toHaveLength(1);
});
