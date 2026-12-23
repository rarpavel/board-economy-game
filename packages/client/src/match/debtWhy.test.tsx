// @vitest-environment jsdom
/**
 * Clarity audit r1 H2: the own debt card says whom it is owed to and why, how much is short, what to do, and what a
 * time out does; the ledger line no longer repeats on it.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState } from '@rollisle/engine';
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
  return apply(s, {
    type: 'SYS_ROLE_RESOLVE',
    by: 'system',
    randomPicks: { 0: 'logist', 1: 'traveler', 2: 'financier' },
    freeOrder: ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'],
  } as Omit<Action, 'seq'>);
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

function show(s: MatchState, withTimer: boolean): HTMLElement | null {
  const session = {
    ...emptySession('m'),
    welcome: { seat: 0, config: s.config as unknown as Config },
    state: project(s, { kind: 'seat', seat: 0 }) as unknown as State,
    timers: withTimer ? { deadlines: [{ scope: 'debt', seat: 0, msLeft: 40_000 }] } : null,
  } as unknown as RoomSession;
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ManagePanel session={session} send={() => undefined} onLeave={() => undefined} />
      </I18nProvider>,
    ),
  );
  return host.querySelector('[data-testid="debt"]');
}

function inDebt(cash: number, amount: number): MatchState {
  const s = started();
  const at = s.config.board.findIndex((d) => d.kind === 'property');
  return {
    ...s,
    seats: s.seats.map((x) => (x.seat === 0 ? { ...x, cash, position: at } : x)),
    interrupts: [
      {
        kind: 'debt',
        debtor: 0,
        creditor: { kind: 'player', seat: 1 },
        amount,
        cause: 'rent',
        resume: { kind: 'postRoll' },
      },
    ],
  } as unknown as MatchState;
}

describe('own debt card says whom, why and what next (clarity audit r1 H2)', () => {
  it('names the creditor and the cell, the shortfall, the way out and the time out', () => {
    const card = show(inDebt(4, 29), true);
    const why = card?.querySelector('[data-testid="debt-why"]')?.textContent ?? '';
    expect(why).toMatch(/^Рента за «.+» → .+$/);
    expect(card?.textContent).toContain('Маєш 4, бракує 25');
    expect(card?.textContent).toContain('потім натисни «Сплатити»');
    expect(card?.querySelector('[data-testid="debt-timeout"]')?.textContent).toContain(
      'банкрутство',
    );
  });

  it('prints the way out once (no repeated ledger line)', () => {
    const card = show(inDebt(4, 29), true);
    expect(card?.querySelector('[data-testid="card-hint"]')).toBeNull();
    expect(card?.textContent?.includes('Збери суму')).toBe(false);
  });

  it('once the sum is there it says so; no timer, no time-out line', () => {
    const card = show(inDebt(40, 29), false);
    expect(card?.textContent).toContain('Суми досить');
    expect(card?.querySelector('[data-testid="debt-timeout"]')).toBeNull();
  });
});
