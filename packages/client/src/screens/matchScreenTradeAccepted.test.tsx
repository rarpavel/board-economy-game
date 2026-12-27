// @vitest-environment jsdom
/**
 * Clarity audit r4 L3 (spec §25 З430): the one who accepted a trade got no word on screen; only the proposer (its own
 * toast) and the players outside the trade (the journal line as a toast) did. Now the accepter gets that line too.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import type { PeopleView } from '../match/usePeople.ts';
import type { PlayedEvent } from '../events/eventQueue.ts';
import { MatchScreen } from './MatchScreen.tsx';

const played: { current: ((p: PlayedEvent) => void) | null } = { current: null };
vi.mock(import('../board/boardEvents.ts'), async (original) => {
  const real = await original();
  return {
    ...real,
    useBoardEvents: (options: Parameters<typeof real.useBoardEvents>[0]) => {
      played.current = options.onEvent;
      return real.useBoardEvents(options);
    },
  };
});

// The board needs WebGL and the skin a server; neither takes part here.
vi.mock('../board/BoardCanvas.tsx', () => ({ BoardCanvas: () => null }));
vi.mock(import('../skin/loadSkin.ts'), async (original) => ({
  ...(await original()),
  loadSkin: () => new Promise(() => {}),
}));
vi.mock(import('../match/usePeople.ts'), async (original) => {
  const people: PeopleView = {
    bySeat: new Map(),
    canAdd: () => false,
    blocked: () => false,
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

/** A 3-seat match after the role pick, seat 0 to move. */
function started(): MatchState {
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
  return s;
}

function session(): RoomSession {
  const s = started();
  return {
    ...emptySession('m'),
    welcome: { seat: 0, config: s.config as unknown as Config },
    state: project(s, { kind: 'seat', seat: 0 as SeatId }) as unknown as State,
    players: [
      { seat: 0, nick: 'Ілля' },
      { seat: 1, nick: 'Соня' },
      { seat: 2, nick: 'Бот' },
    ],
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

const toasts = (): string =>
  [...document.querySelectorAll('.rl-toasts')].map((t) => t.textContent ?? '').join(' ');

function render(): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <MatchScreen
          session={session()}
          feed={() => () => {}}
          send={() => {}}
          onImBack={() => {}}
          onLeave={() => {}}
        />
      </I18nProvider>,
    ),
  );
}

const accepted = (from: number, to: number): PlayedEvent =>
  ({
    seq: 20,
    event: { type: 'TRADE_ACCEPTED', payload: { from, to } },
    durationMs: 0,
  }) as unknown as PlayedEvent;

it('the one who accepted reads that the trade went through', () => {
  render();
  expect(toasts()).not.toContain('Обмін');
  // Соня offered, Ілля (this seat) accepted.
  act(() => played.current?.(accepted(1, 0)));
  expect(toasts()).toContain('Обмін: Соня і Ілля');
});

it('a player outside the trade still reads it, as before', () => {
  render();
  act(() => played.current?.(accepted(1, 2)));
  expect(toasts()).toContain('Обмін: Соня і Бот');
});

it('the proposer gets their own toast, not the journal line as well', () => {
  render();
  // Ілля (this seat) offered, Соня accepted.
  act(() => played.current?.(accepted(0, 1)));
  expect(toasts()).toContain('Соня: обмін прийнято');
  expect(toasts()).not.toContain('Обмін: Ілля і Соня');
});
