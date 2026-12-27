// @vitest-environment jsdom
/**
 * Scenario audit r7 group 3 (spec §25 З405): Ілля surrendered and watches, Соня (the last at the table) dropped and
 * the room paused. Ілля neither holds nor lifts that pause: his «Ти поза грою» banner says whom it waits for, in the
 * one banner slot over the board (live check: a second banner lay over the first and hid «На головну»).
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
import { MatchScreen } from './MatchScreen.tsx';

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

/** Ілля at seat 0 surrendered; Соня at seat 1 is a person at the table, not connected; seat 2 a bot. */
function sessionOf(me: SeatId | null, soloPaused: boolean): RoomSession {
  const s0 = apply(started(), { by: 0, type: 'FORFEIT' } as unknown as Omit<Action, 'seq'>);
  return {
    ...emptySession('m'),
    welcome: { seat: me, config: s0.config as unknown as Config },
    state: project(
      s0,
      me === null ? { kind: 'spectator' } : { kind: 'seat', seat: me },
    ) as unknown as State,
    players: [
      { seat: 0, nick: 'Ілля' },
      { seat: 1, nick: 'Соня' },
    ],
    presence: {
      type: 'presence',
      seq: s0.seq,
      seats: [
        { seat: 0, control: 'human', connected: true },
        { seat: 1, control: 'substitute', connected: false },
        { seat: 2, control: 'bot', connected: true },
      ],
    },
    soloPaused,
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

function render(session: RoomSession): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <MatchScreen
          session={session}
          feed={() => () => {}}
          send={() => {}}
          onImBack={() => {}}
          onLeave={() => {}}
        />
      </I18nProvider>,
    ),
  );
}

it('one who surrendered: whom the pause waits for, in the «Ти поза грою» banner with «На головну»', () => {
  render(sessionOf(0 as SeatId, true));
  const out = host.querySelector('[data-testid="out-banner"]');
  expect(out?.textContent).toContain('Чекаємо: Соня. Партія на паузі до 30 хв');
  expect(out?.querySelector('[data-testid="out-leave"]')).not.toBeNull();
  expect(host.querySelectorAll('[data-testid="pause-waits"]')).toHaveLength(1);
});

it('no pause, no line', () => {
  render(sessionOf(0 as SeatId, false));
  expect(host.querySelector('[data-testid="out-banner"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="pause-waits"]')).toBeNull();
});

it('the one at the table gets no such line (their own «Продовжити?»)', () => {
  render(sessionOf(1 as SeatId, true));
  expect(host.querySelector('[data-testid="pause-waits"]')).toBeNull();
});
