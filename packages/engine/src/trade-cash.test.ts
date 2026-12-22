/**
 * D268 (spec §25 З7, code audit r1 H1): cash goes one way only in a trade. With cash on both sides the 67% rule
 * (К2) and the 1.49× price cap (Р4-К1) compared gross sums, so any gift or price hid in the «noise».
 */
import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from './config.ts';
import { reduce } from './reduce.ts';
import type { Action } from './types/actions.ts';
import type { RoleId, SeatId } from './types/config.ts';
import type { Result } from './types/result.ts';
import type { MatchState, RoomSettings, TradeBundle } from './types/state.ts';

const SETTINGS: RoomSettings = {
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
};
const ALL = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14'].concat([
  'G1',
  'G2',
  'G3',
  'G4',
  'G5',
  'G6',
]);

let seq = 0;
function ok(r: Result): MatchState {
  if (!r.ok) throw new Error(`rejected ${r.error}`);
  return r.state;
}

/** Four seats in play; seat 0 starts with A 3 (70). */
function playing(): MatchState {
  seq = 0;
  let s = ok(
    reduce(
      null as unknown as MatchState,
      {
        seq: ++seq,
        by: 'system',
        type: 'SYS_START',
        config: createRulesetConfig(40, 4),
        settings: SETTINGS,
        seatOrder: ['p0', 'p1', 'p2', 'p3'],
        deckOrder: ALL,
        globalMiniOrder: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
        startObjects: { 0: 3 },
      } as Action,
    ),
  );
  const offers: Partial<Record<SeatId, [RoleId, RoleId]>> = {
    0: ['builder', 'logist'],
    1: ['traveler', 'auctioneer'],
    2: ['financier', 'negotiator'],
    3: ['auctioneer', 'traveler'],
  };
  s = ok(reduce(s, { seq: ++seq, by: 'system', type: 'SYS_ROLE_OFFERS', offers } as Action));
  return ok(
    reduce(s, {
      seq: ++seq,
      by: 'system',
      type: 'SYS_ROLE_RESOLVE',
      randomPicks: {},
      freeOrder: [],
    } as Action),
  );
}

const bundle = (cash: number, cells: number[] = []): TradeBundle => ({ cash, cells, jailPass: 0 });

function offer(s: MatchState, give: TradeBundle, get: TradeBundle): Result {
  return reduce(s, { seq: ++seq, by: 0, type: 'TRADE_OFFER', to: 1, give, get } as Action);
}

describe('cash on one side of a trade only (D268)', () => {
  it('rejects a cash gift hidden on both sides (audit S1: give 1800, get 1206)', () => {
    const s = playing();
    expect(offer(s, bundle(1800), bundle(1206))).toMatchObject({
      ok: false,
      error: 'TRADE_UNFAIR',
    });
  });

  it('rejects a cell sold far above the cap with change back (audit S2: 1900 for A 3 and 1203)', () => {
    const s = playing();
    const r = reduce(s, {
      seq: ++seq,
      by: 1,
      type: 'TRADE_OFFER',
      to: 0,
      give: bundle(1900),
      get: bundle(1203, [3]),
    } as Action);
    expect(r).toMatchObject({ ok: false, error: 'TRADE_UNFAIR' });
  });

  it('rejects a counter with cash on both sides', () => {
    let s = playing();
    s = ok(offer(s, bundle(0, [3]), bundle(100)));
    const id = s.lastOfferId;
    const r = reduce(s, {
      seq: ++seq,
      by: 1,
      type: 'TRADE_COUNTER',
      offerId: id,
      expectedVersion: 1,
      give: bundle(100),
      get: bundle(10, [3]),
    } as Action);
    expect(r).toMatchObject({ ok: false, error: 'TRADE_UNFAIR' });
  });

  it('still allows a cell with cash from one side, the same net deal', () => {
    const s = playing();
    // 1900 against A 3 + 1203 nets to 697 for A 3: over the 1.49× cap, so the honest form is refused too.
    expect(offer(s, bundle(0, [3]), bundle(697))).toMatchObject({
      ok: false,
      error: 'TRADE_UNFAIR',
    });
    // Within the cap the one-sided form passes.
    expect(offer(s, bundle(0, [3]), bundle(104)).ok).toBe(true);
    expect(offer(s, bundle(30, [3]), bundle(0, [])).ok).toBe(false);
  });
});
