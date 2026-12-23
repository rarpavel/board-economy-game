// @vitest-environment jsdom
/**
 * Safety audit r1 M3 (D324): an offer from a player the viewer blocked during the match is rejected at once and its
 * card is not shown; offers from others still show.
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
import { TradePanel } from './TradePanel.tsx';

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
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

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

it('the offer of a blocked seat is rejected once and not shown; another seat still shows', async () => {
  let s = started({ 3: 1 as SeatId, 1: 2 as SeatId });
  s = offered(s, 1 as SeatId, 3);
  s = offered(s, 2 as SeatId, 1);
  const sent: ClientIntent[] = [];
  const send = vi.fn((a: ClientIntent) => sent.push(a));
  const blockedSeat = (seat: number): boolean => seat === 1;
  const render = (): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <TradePanel session={sessionOf(s)} send={send} blockedSeat={blockedSeat} />
        </I18nProvider>,
      ),
    );
  render();
  render();
  const fromBlocked = Object.values(s.trades).find((o) => o.from === 1);
  expect(sent).toEqual([{ type: 'TRADE_REJECT', offerId: fromBlocked?.id }]);
  expect(host.querySelectorAll('[data-testid="trade-incoming"]')).toHaveLength(1);
});
