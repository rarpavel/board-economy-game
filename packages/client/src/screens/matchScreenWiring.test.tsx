// @vitest-environment jsdom
/**
 * Tech-lead audit r3 M2: three lines of MatchScreen's wiring that no test caught when mutated. The names of seats
 * without a nick follow the waiting room's slots (`seatSlots`, spec §25 З109), a seat that pressed «Вийти» gets the
 * «вихід з гри» toast once (D243, З150), and «Будувати» for a seat out of the match says so (D493), not «збери
 * групу». Rendered as in matchScreenBlocked.test.tsx.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { MatchScreen } from './MatchScreen.tsx';

// The board needs WebGL and the skin a server; neither takes part here.
vi.mock('../board/BoardCanvas.tsx', () => ({ BoardCanvas: () => null }));
vi.mock(import('../skin/loadSkin.ts'), async (original) => ({
  ...(await original()),
  loadSkin: () => new Promise(() => {}),
}));
// A phone: the dock with «Будувати» is the phone frame's (jsdom has no screen size).
vi.mock(import('../layout/useLayoutClass.ts'), async (original) => ({
  ...(await original()),
  useLayoutClass: () => 'phonePortrait' as const,
  useLandscape: () => false,
}));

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
function started(owners: Readonly<Record<number, SeatId>> = {}): MatchState {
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

function sessionOf(s: MatchState, extra: Partial<RoomSession> = {}): RoomSession {
  return {
    ...emptySession('m'),
    welcome: { seat: 0, config: s.config as unknown as Config },
    state: project(s, { kind: 'seat', seat: 0 }) as unknown as State,
    ...extra,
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

function screen(session: RoomSession) {
  return (
    <I18nProvider locale="uk">
      <MatchScreen
        session={session}
        feed={() => () => {}}
        send={() => {}}
        onImBack={() => {}}
        onLeave={() => {}}
      />
    </I18nProvider>
  );
}

it('a seat without a nick is «Гравець N» by its waiting-room slot', () => {
  // Seat 1 sat in slot 5 of the waiting room; the turn order put it second.
  act(() => root.render(screen(sessionOf(started(), { seatSlots: [{ seat: 1, slot: 5 }] }))));
  expect(host.textContent).toContain('Гравець 6');
});

it('a seat that left with «Вийти» gets the «вихід з гри» toast, once', () => {
  const s = started();
  const left = (seats: number[], seq: number) =>
    ({ type: 'leftSeats', seq, seats }) as unknown as RoomSession['leftSeats'];
  const toast = 'Гравець 2: вихід з гри, грає бот';
  act(() => root.render(screen(sessionOf(s, { leftSeats: left([], 1) }))));
  expect(host.textContent).not.toContain(toast);
  act(() => root.render(screen(sessionOf(s, { leftSeats: left([1], 2) }))));
  const toasts = (): string => document.querySelector('.rl-toasts')?.textContent ?? '';
  expect(toasts()).toContain(toast);
  // The same list again is no news.
  act(() => root.render(screen(sessionOf(s, { leftSeats: left([1], 3) }))));
  expect(toasts().split(toast)).toHaveLength(2);
});

it('«Будувати» for a bankrupt seat says it is out of the match', () => {
  const s = started();
  const out: MatchState = {
    ...s,
    seats: s.seats.map((x) => (x.seat === 0 ? { ...x, status: 'bankrupt' } : x)),
  } as MatchState;
  act(() => root.render(screen(sessionOf(out))));
  const build = host.querySelector<HTMLButtonElement>('[data-testid="dock-build"]');
  expect(build).not.toBeNull();
  // The toasts live in their own layer, outside the screen.
  const toasts = (): string => document.querySelector('.rl-toasts')?.textContent ?? '';
  expect(toasts()).not.toContain('Ти поза грою');
  act(() => build?.click());
  expect(toasts()).toContain('Ти поза грою, майно пішло на аукціони');
  expect(toasts()).not.toContain('Збери повну групу');
});
