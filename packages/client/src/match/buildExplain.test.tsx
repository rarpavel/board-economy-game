// @vitest-environment jsdom
/**
 * Clarity audit r1 H4: the build basket explains its prices and how to fill it. An empty basket says to tap «+»; a
 * discounted level shows its usual price; the fair's and the role's discounts say they are already in the total; the
 * «−» that takes a picked level out is named for that.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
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

function render(s: MatchState): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ManagePanel session={sessionOf(s)} send={() => {}} onLeave={() => {}} />
      </I18nProvider>,
    ),
  );
  const build = host.querySelector<HTMLButtonElement>('[data-key="build"]');
  act(() => build?.click());
}

const withSeat = (s: MatchState, over: Record<string, unknown>): MatchState =>
  ({ ...s, seats: s.seats.map((x) => (x.seat === 0 ? { ...x, ...over } : x)) }) as MatchState;

// Group A = cells 1, 3, 4 (engine config, spec §2).
describe('build basket explains itself (clarity audit r1 H4)', () => {
  it('an empty basket says how to fill it', () => {
    render(started({ 1: 0, 3: 0, 4: 0 }));
    expect(host.querySelector('[data-testid="basket-empty"]')?.textContent).toBe(
      "Натисни + біля об'єкта: за раз один рівень на кожен",
    );
  });

  it('a level on the fair shows its usual price, and the discount is said to be in the total', () => {
    render(withSeat(started({ 1: 0, 3: 0, 4: 0 }), { fairDiscountThisTurn: true }));
    const usual = host.querySelector('[data-testid="basket-usual"]');
    expect(usual?.textContent).toMatch(/\(звичайна ціна \d+\)$/);
    const plus = host.querySelector<HTMLButtonElement>('.basket .stepper');
    expect(plus?.getAttribute('aria-label')).toBe('Додати рівень');
    act(() => plus?.click());
    expect(plus?.getAttribute('aria-label')).toBe('Прибрати рівень');
    expect(host.querySelector('[data-testid="basket-fair"]')?.textContent).toMatch(
      /на один рівень, уже в сумі$/,
    );
    expect(host.querySelector('[data-testid="basket-empty"]')).toBeNull();
  });

  it('the builder role says its saving is already in the total', () => {
    render(withSeat(started({ 1: 0, 3: 0, 4: 0 }), { role: 'builder' }));
    act(() => host.querySelector<HTMLButtonElement>('.basket .stepper')?.click());
    expect(host.querySelector('[data-testid="basket-role"]')?.textContent).toMatch(
      /^Будівельник: −\d+, уже в сумі$/,
    );
  });
});
