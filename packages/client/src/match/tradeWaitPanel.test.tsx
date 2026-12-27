// @vitest-environment jsdom
/**
 * Code audit r3 rules M1 (spec §25 З191, D451): «Надіслати» counts down the room's wait before a new offer to the same
 * seat (20 s after a rejection, 5 s after this seat's own cancel), and a sent draft stays open until the room takes it.
 * The state is a real engine state projected for seat 0 (as in tradeRepeatPanel.test.tsx).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { requestHintAction } from './hintAction.ts';
import { TradePanel } from './TradePanel.tsx';
import { noteWaits } from './tradeWait.ts';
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
  vi.useRealTimers();
});

const offer = (id: number, createdSeq: number) => ({
  id,
  version: 0,
  openedBeforeLimit: false,
  from: 0,
  to: 2,
  give: { cash: 100, cells: [], jailPass: 0 },
  get: { cash: 0, cells: [4], jailPass: 0 },
  createdSeq,
  ttlMs: 30000,
  pausedWhileBlocked: false,
});

/** The session after this seat's offer to seat 2 closed with `type` in batch `seq`. */
function closed(session: RoomSession, type: string, seq = 5): RoomSession {
  const before = { ...session.state, trades: { 7: offer(7, 1) } } as unknown as State;
  const ev = { type, payload: { offerId: 7, from: 0, to: 2 } } as unknown as WireEvent;
  return { ...session, tradeWaits: noteWaits({}, before, 0, [ev], seq) };
}

function render(session: RoomSession, sent: unknown[] = []): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <TradePanel session={session} send={(a) => sent.push(a)} />
      </I18nProvider>,
    ),
  );
}

function open(session: RoomSession, sent: unknown[] = []): Element | null {
  render(session, sent);
  act(() => requestHintAction({ kind: 'trade', target: 2, cell: 4, cash: 80, give: null }));
  return host.querySelector('[data-testid="trade-draft"]');
}

const sendButton = (): Element | null =>
  host.querySelector('[data-testid="trade-draft"] .trade-send');

// Group A = cells 1, 3, 4 (engine config, spec §2).
describe('«Надіслати» waits as the room does (code audit r3 M1)', () => {
  const base = () => sessionOf(started({ 1: 0, 3: 0, 4: 2 }));

  it('counts 20 s down after a rejection, then sends again', () => {
    vi.useFakeTimers();
    open(closed(base(), 'TRADE_REJECTED'));
    expect(sendButton()?.textContent).toBe('Надіслати через 20 с');
    expect(sendButton()?.getAttribute('aria-disabled')).toBe('true');
    act(() => vi.advanceTimersByTime(19_000));
    expect(sendButton()?.textContent).toBe('Надіслати через 1 с');
    act(() => vi.advanceTimersByTime(1000));
    expect(sendButton()?.textContent).toBe('Надіслати');
    expect(sendButton()?.getAttribute('aria-disabled')).toBe('false');
  });

  it('5 s after this seat cancelled its own offer', () => {
    vi.useFakeTimers();
    open(closed(base(), 'TRADE_CANCELLED'));
    expect(sendButton()?.textContent).toBe('Надіслати через 5 с');
  });

  it('a draft to another seat does not wait', () => {
    render(closed(base(), 'TRADE_REJECTED'));
    act(() => requestHintAction({ kind: 'trade', target: 1, cell: 4, cash: 80, give: null }));
    expect(sendButton()?.textContent).toBe('Надіслати');
  });

  it('a sent draft stays open through a refusal and closes once the room shows the offer', () => {
    const sent: unknown[] = [];
    const s0 = base();
    open(s0, sent);
    act(() => (sendButton() as HTMLElement).click());
    expect(sent).toHaveLength(1);
    expect(host.querySelector('[data-testid="trade-draft"]')).not.toBeNull();
    const refused = {
      ...s0,
      lastRejection: { type: 'rejected', clientActionId: 'a', code: 'TRADE_COOLDOWN' },
    } as unknown as RoomSession;
    render(refused, sent);
    expect(host.querySelector('[data-testid="trade-draft"]')).not.toBeNull();
    act(() => (sendButton() as HTMLElement).click());
    expect(sent).toHaveLength(2);
    const seq = (s0.state as State).seq;
    const taken = {
      ...refused,
      sentOffers: { 2: seq + 1 },
      state: { ...refused.state, seq: seq + 1, trades: { 8: offer(8, seq + 1) } },
    } as unknown as RoomSession;
    render(taken, sent);
    expect(host.querySelector('[data-testid="trade-draft"]')).toBeNull();
  });

  it('a remount keeps the time already waited (layout change)', () => {
    vi.useFakeTimers();
    const s = closed(base(), 'TRADE_REJECTED');
    open(s);
    act(() => vi.advanceTimersByTime(12_000));
    act(() => root.unmount());
    root = createRoot(host);
    open(s);
    expect(sendButton()?.textContent).toBe('Надіслати через 8 с');
  });

  it("«Змінити» on that seat's offer is not asked to wait (D161)", () => {
    const s = closed(base(), 'TRADE_REJECTED');
    const incoming = {
      ...offer(9, 2),
      from: 2,
      to: 0,
      give: { cash: 0, cells: [4], jailPass: 0 },
      get: { cash: 100, cells: [], jailPass: 0 },
    };
    render({ ...s, state: { ...s.state, trades: { 9: incoming } } } as unknown as RoomSession);
    const counter = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Змінити');
    act(() => (counter as HTMLElement).click());
    expect(sendButton()?.textContent).toBe('Надіслати');
  });

  it('a debtor in its own debt phase is not asked to wait (D48)', () => {
    const s = closed(base(), 'TRADE_REJECTED');
    const debt = {
      kind: 'debt',
      debtor: 0,
      creditor: 'bank',
      amount: 50,
      cause: 'tax',
      resume: { kind: 'postRoll' },
    };
    open({ ...s, state: { ...s.state, interrupts: [debt] } } as unknown as RoomSession);
    expect(sendButton()?.textContent).toBe('Надіслати');
  });
});
