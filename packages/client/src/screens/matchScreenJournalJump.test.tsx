// @vitest-environment jsdom
/**
 * UI re-audit r9 M2 (spec §25 З426): back on a hidden tab, the motion queue was more than two turns behind and jumped
 * to the latest state. The turns it dropped still go into the match journal, in order, so the player can read what
 * happened while they were away.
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
import type { DroppedEvent } from '../events/eventQueue.ts';
import { MatchScreen } from './MatchScreen.tsx';

const resync: { current: ((dropped: readonly DroppedEvent[]) => void) | null } = { current: null };
vi.mock(import('../board/boardEvents.ts'), async (original) => {
  const real = await original();
  return {
    ...real,
    useBoardEvents: (options: Parameters<typeof real.useBoardEvents>[0]) => {
      resync.current = options.onResync ?? null;
      return real.useBoardEvents(options);
    },
  };
});
// The journal column stands beside the board on a desktop.
vi.mock(import('../layout/useLayoutClass.ts'), async (original) => ({
  ...(await original()),
  useLayoutClass: () => 'desktop' as const,
}));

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

const dropped = (seq: number, type: string, payload: Record<string, unknown>): DroppedEvent =>
  ({ seq, event: { type, payload } }) as unknown as DroppedEvent;

it('the turns a jump skipped are written into the journal, oldest first', () => {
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
  const journal = (): string[] =>
    [...host.querySelectorAll('[data-testid="journal"] li')].map((li) => li.textContent ?? '');
  // Only the empty-journal line so far.
  expect(journal()).toEqual(['Подій ще не було']);
  expect(resync.current).not.toBeNull();
  act(() =>
    resync.current?.([
      dropped(9, 'DICE_ROLLED', { seat: 1, dice: [1, 2] }),
      dropped(9, 'MOVED', { seat: 1, from: 0, to: 3, steps: 3 }),
      dropped(10, 'PROPERTY_BOUGHT', { seat: 1, cell: 3, price: 60 }),
      dropped(11, 'MORTGAGED', { seat: 2, cell: 9 }),
    ]),
  );
  const lines = journal();
  // Newest first: the move (a spoken line live), then the purchase, then the mortgage.
  expect(lines).toHaveLength(3);
  expect(lines[0]).toContain('Застава');
  expect(lines[1]).toContain('Купівля');
  expect(lines[2]).toContain('Соня');
});

it('a full state (nothing dropped) adds no line', () => {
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
  const text = (): string => host.querySelector('[data-testid="journal"]')?.textContent ?? '';
  const before = text();
  act(() => resync.current?.([]));
  expect(text()).toBe(before);
});
