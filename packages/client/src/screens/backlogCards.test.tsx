// @vitest-environment jsdom
/**
 * Postponed findings A13–A15 (spec §25 З467): «Будувати» lights its own dock slot, the own debt lights «Майно», «Обмін»
 * opens on a person rather than the first bot, and «Моє майно» over a buy card says what is still short.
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

import { TradePanel } from '../match/TradePanel.tsx';
import { ManagePanel } from '../match/ManagePanel.tsx';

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

const slot = (id: string): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>(`[data-testid="dock-${id}"]`);
const lit = (id: string): boolean => slot(id)?.getAttribute('aria-pressed') === 'true';
const sheetOpen = (): boolean =>
  host.querySelector('[data-testid="match-sheet"]')?.hasAttribute('hidden') === false;
const groupA = (s: MatchState): number[] =>
  s.config.board.flatMap((d, i) => (d.kind === 'property' && d.group === 'A' ? [i] : []));

it('A13: the slot that opened the sheet is lit; a second tap closes it', () => {
  const own = Object.fromEntries(groupA(started()).map((c) => [c, 0 as SeatId]));
  act(() => root.render(screen(sessionOf(started(own)))));
  act(() => slot('build')?.click());
  expect(sheetOpen()).toBe(true);
  expect(host.querySelector('[data-testid="basket"]')).not.toBeNull();
  expect([lit('build'), lit('property')]).toEqual([true, false]);
  // «Майно» goes from the basket to the list in the same sheet.
  act(() => slot('property')?.click());
  expect(sheetOpen()).toBe(true);
  expect([lit('build'), lit('property')]).toEqual([false, true]);
  act(() => slot('property')?.click());
  expect(sheetOpen()).toBe(false);
  act(() => slot('build')?.click());
  act(() => slot('build')?.click());
  expect(sheetOpen()).toBe(false);
  expect([lit('build'), lit('property')]).toEqual([false, false]);
});

it('A13: with the basket folded inside the sheet «Будувати» opens it again, not closes the sheet', () => {
  const own = Object.fromEntries(groupA(started()).map((c) => [c, 0 as SeatId]));
  act(() => root.render(screen(sessionOf(started(own)))));
  act(() => slot('build')?.click());
  act(() => host.querySelector<HTMLButtonElement>('[data-key="build"]')?.click());
  expect(host.querySelector('[data-testid="basket"]')).toBeNull();
  expect([lit('build'), lit('property')]).toEqual([false, true]);
  act(() => slot('build')?.click());
  expect(sheetOpen()).toBe(true);
  expect(host.querySelector('[data-testid="basket"]')).not.toBeNull();
});

it('A13: the own debt lights «Майно», whose sheet it holds open', () => {
  const s = started({ 1: 0 });
  const debt = {
    ...s,
    interrupts: [
      {
        kind: 'debt',
        debtor: 0,
        amount: 5000,
        creditor: { kind: 'bank' },
        cause: 'tax',
        queue: [],
      },
    ],
  } as unknown as MatchState;
  act(() => root.render(screen(sessionOf(debt))));
  expect(host.querySelector('[data-testid="debt"]')).not.toBeNull();
  expect(lit('property')).toBe(true);
});

const player = (seat: number) => ({ seat, userId: `u${seat}`, nick: `N${seat}`, tag: null });
function draftTo(extra: Partial<RoomSession>): string | null {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <TradePanel
          key={JSON.stringify(extra)}
          session={sessionOf(started(), extra)}
          send={() => {}}
        />
      </I18nProvider>,
    ),
  );
  act(() => host.querySelector<HTMLButtonElement>('[data-key="trade"]')?.click());
  return (
    host.querySelector('[data-testid="trade-draft"] h2, [data-testid="trade-draft"] h3')
      ?.textContent ?? null
  );
}

it('A14: «Обмін» opens on the person, on the first seat when there is none or they left', () => {
  const people = { players: [player(0), player(2)] } as Partial<RoomSession>;
  const first = draftTo({});
  const person = draftTo(people);
  expect(first).not.toBeNull();
  expect(person).not.toBe(first);
  expect(
    draftTo({
      ...people,
      leftSeats: { type: 'leftSeats', seq: 1, seats: [2] },
    } as Partial<RoomSession>),
  ).toBe(first);
});

it('A15: «Моє майно» says what the buy is short of, then that there is enough', () => {
  const buying = (cash: number): MatchState => {
    const s = started({ 1: 0 });
    return {
      ...s,
      seats: s.seats.map((x) => (x.seat === 0 ? { ...x, cash, position: 4 } : x)),
      turn: s.turn === null ? null : { ...s.turn, phase: 'awaitBuy' },
    } as MatchState;
  };
  const show = (cash: number): string | undefined => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ManagePanel
            session={sessionOf(buying(cash))}
            send={() => {}}
            onLeave={() => {}}
            exitInMenu
            listAlways
          />
        </I18nProvider>,
      ),
    );
    return host.querySelector('[data-testid="buy-gap"]')?.textContent ?? undefined;
  };
  // Enough from the start: nothing to say.
  expect(show(5000)).toBeUndefined();
  expect(show(10)).toMatch(/^До покупки бракує \d+ · /);
  expect(show(5000)).toMatch(/^Суми досить, можна купити · /);
});
