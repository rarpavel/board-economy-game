// @vitest-environment jsdom
/**
 * Scenario audit r1 group 2: H1, the draft says when the room would refuse it as the same rejected offer again and
 * holds «Надіслати»; M4, each side's cash comes before its holdings, so a long list never hides it. The state is a
 * real engine state projected for seat 0 (as in hintPanels.test.tsx); the draft opens from the L04 hint.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { requestHintAction } from './hintAction.ts';
import { TradePanel } from './TradePanel.tsx';
import { noteClosed } from './tradeRepeat.ts';
import type { WireEvent } from '@rollisle/protocol';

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

function rejected(session: RoomSession, cash: number): RoomSession {
  const offer = {
    id: 7,
    version: 0,
    openedBeforeLimit: false,
    from: 0,
    to: 2,
    give: { cash, cells: [], jailPass: 0 },
    get: { cash: 0, cells: [4], jailPass: 0 },
    createdSeq: 1,
    ttlMs: 30000,
    pausedWhileBlocked: false,
  };
  const before = { ...session.state, trades: { 7: offer } } as unknown as State;
  const ev = {
    type: 'TRADE_REJECTED',
    payload: { offerId: 7, from: 0, to: 2 },
  } as unknown as WireEvent;
  return { ...session, closedOffers: noteClosed({}, before, 0, [ev]) };
}

function open(session: RoomSession, cash: number): Element | null {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <TradePanel session={session} send={() => {}} />
      </I18nProvider>,
    ),
  );
  act(() => requestHintAction({ kind: 'trade', target: 2, cell: 4, cash, give: null }));
  return host.querySelector('[data-testid="trade-draft"]');
}

// Group A = cells 1, 3, 4 (engine config, spec §2).
describe('trade draft after a rejected offer (scenario audit r1 group 2)', () => {
  it('H1: the same offer again says why and holds «Надіслати»', () => {
    const draft = open(rejected(sessionOf(started({ 1: 0, 3: 0, 4: 2 })), 100), 95);
    expect(draft?.querySelector('[data-testid="trade-repeat"]')?.textContent).toContain(
      'більш ніж на 10',
    );
    expect(draft?.querySelector('.trade-send')?.getAttribute('aria-disabled')).toBe('true');
  });

  it('H1: a sum more than 10% away is a new offer', () => {
    const draft = open(rejected(sessionOf(started({ 1: 0, 3: 0, 4: 2 })), 100), 80);
    expect(draft?.querySelector('[data-testid="trade-repeat"]')).toBeNull();
    expect(draft?.querySelector('.trade-send')?.getAttribute('aria-disabled')).toBe('false');
  });

  it('M4: on each side the cash field comes before the holdings', () => {
    const draft = open(sessionOf(started({ 1: 0, 3: 0, 4: 2, 6: 2, 8: 2, 9: 2 })), 180);
    for (const side of draft?.querySelectorAll('fieldset') ?? []) {
      const cash = side.querySelector('input');
      const first = side.querySelector('[data-cell]');
      if (cash === null || first === null) continue;
      expect(cash.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});
