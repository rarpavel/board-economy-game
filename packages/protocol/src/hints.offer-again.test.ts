/**
 * Spec §25 З361 (D621; code audit r5 rules M1): «Збери групу» (L04) comes back when the seat's turn starts while it
 * holds two of a group whose third is at another active seat, until its first deal.
 */
import { createRulesetConfig, reduce } from '@rollisle/engine';
import type { Action, DomainEvent, MatchState, RoomSettings, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { hintsFor, learnedBy, type Ledger } from './hints.ts';
import type { HintMessage, LedgerConcept, OfferButton } from './ledger.ts';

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

function apply(s: MatchState | null, a: Omit<Action, 'seq'>): MatchState {
  const r = reduce(s as MatchState, { ...a, seq: (s?.seq ?? 0) + 1 } as Action);
  if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
  return r.state;
}

/** 2 seats after the role pick, seat 0 to roll; group A = 1, 3, 4: seat 0 holds 1 and 3, seat 1 holds 4. */
function twoOfA(): MatchState {
  const config = createRulesetConfig(40, 2);
  let s = apply(null, {
    type: 'SYS_START',
    by: 'system',
    config,
    settings: SETTINGS,
    seatOrder: ['p0', 'p1'],
    deckOrder: config.deck.map((c) => c.id),
    globalMiniOrder: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
  } as Omit<Action, 'seq'>);
  const offers = { 0: ['builder', 'auctioneer'], 1: ['logist', 'auctioneer'] };
  s = apply(s, { type: 'SYS_ROLE_OFFERS', by: 'system', offers } as Omit<Action, 'seq'>);
  s = apply(s, {
    type: 'SYS_ROLE_RESOLVE',
    by: 'system',
    randomPicks: { 0: 'builder', 1: 'logist' },
    freeOrder: ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'],
  } as Omit<Action, 'seq'>);
  const owner: Record<number, SeatId> = { 1: 0, 3: 0, 4: 1 };
  return { ...s, cells: s.cells.map((c) => ({ ...c, owner: owner[c.index] ?? c.owner })) };
}

const button: OfferButton = { kind: 'cash', target: 1, cell: 4, amount: 87 };
const turnStarted = (seat: number): DomainEvent =>
  ({ type: 'TURN_STARTED', payload: { seat } }) as unknown as DomainEvent;

function hints(
  events: readonly DomainEvent[],
  ledger: Ledger = {},
  sent: readonly LedgerConcept[] = ['L04'],
  s: MatchState = twoOfA(),
): HintMessage[] {
  return hintsFor({
    seat: 0 as SeatId,
    before: s,
    after: s,
    events,
    ledger,
    sentInMatch: new Set(sent),
    lineSentThisTurn: false,
    offer: () => button,
  });
}

describe('«Збери групу» comes back until the first deal (З361)', () => {
  it('at the start of its own turn, though already shown in this match, with the button', () => {
    expect(hints([turnStarted(0)])).toEqual([{ type: 'hint', concept: 'L04', params: { button } }]);
  });

  it('not at another seat’s turn, nor without a turn start', () => {
    expect(hints([turnStarted(1)])).toEqual([]);
    expect(hints([])).toEqual([]);
  });

  it('not once learned, nor in the last round', () => {
    expect(hints([turnStarted(0)], { L04: { shown: 3, done: true } })).toEqual([]);
    expect(hints([turnStarted(0)], {}, ['L04'], { ...twoOfA(), lastRound: true })).toEqual([]);
  });

  it('gives way to any other line hint of that turn, and waits while its own offer is open', () => {
    const rent = {
      type: 'MONEY',
      payload: { cause: 'rent', from: 0, to: 1, amount: 10 },
    } as unknown as DomainEvent;
    expect(hints([turnStarted(0), rent]).map((h) => h.concept)).toEqual(['L03']);
    const open = { ...twoOfA(), trades: { o1: { from: 0, to: 1 } } } as unknown as MatchState;
    expect(hints([turnStarted(0)], {}, ['L04'], open)).toEqual([]);
  });

  it('a deal learns it, from either side', () => {
    const s = twoOfA();
    for (const [from, to] of [
      [0, 1],
      [1, 0],
    ] as const) {
      const events = [{ type: 'TRADE_ACCEPTED', payload: { from, to } } as unknown as DomainEvent];
      expect(learnedBy({ seat: 0 as SeatId, before: s, after: s, events })).toContain('L04');
    }
  });
});
