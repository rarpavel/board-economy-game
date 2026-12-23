/** Clarity audit r2 H3: a completed group's L06 is not lost to an earlier hint of the turn or to a blocked moment. */
import { createRulesetConfig, reduce } from '@rollisle/engine';
import type { Action, DomainEvent, MatchState, RoomSettings, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { hintsFor, type HintInput, type Ledger } from './hints.ts';
import { HintMessage, type LedgerConcept, type OfferButton } from './ledger.ts';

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

function apply(s: MatchState | null, a: Omit<Action, 'seq'>): Step {
  const r = reduce(s as MatchState, { ...a, seq: (s?.seq ?? 0) + 1 } as Action);
  if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
  return { before: s as MatchState, after: r.state, events: r.events };
}

interface Step {
  readonly before: MatchState;
  readonly after: MatchState;
  readonly events: readonly DomainEvent[];
}

/** 2 seats after the role pick: seat 0 builder, seat 1 logist, seat 0 to roll. */
function started(): MatchState {
  const config = createRulesetConfig(40, 2);
  let s = apply(null, {
    type: 'SYS_START',
    by: 'system',
    config,
    settings: SETTINGS,
    seatOrder: ['p0', 'p1'],
    deckOrder: config.deck.map((c) => c.id),
    globalMiniOrder: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
  } as Omit<Action, 'seq'>).after;
  const offers = { 0: ['builder', 'auctioneer'], 1: ['logist', 'auctioneer'] };
  s = apply(s, { type: 'SYS_ROLE_OFFERS', by: 'system', offers } as Omit<Action, 'seq'>).after;
  return apply(s, {
    type: 'SYS_ROLE_RESOLVE',
    by: 'system',
    randomPicks: { 0: 'builder', 1: 'logist' },
    freeOrder: ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'],
  } as Omit<Action, 'seq'>).after;
}

const own = (s: MatchState, seat: SeatId, cells: readonly number[]): MatchState => ({
  ...s,
  cells: s.cells.map((x) => (cells.includes(x.index) ? { ...x, owner: seat } : x)),
});

const roll = (s: MatchState, d1: number, d2: number): Step =>
  apply(s, {
    type: 'ROLL',
    by: s.turn?.seat ?? 0,
    dice: [d1, d2],
    spare: { dice: [1, 1, 1], deckOrder: s.config.deck.map((c) => c.id) },
  } as Omit<Action, 'seq'>);
const act = (s: MatchState, a: Record<string, unknown>): Step =>
  apply(s, a as unknown as Omit<Action, 'seq'>);

const noOffer = (): OfferButton | null => null;

function hints(
  step: Step,
  seat: SeatId,
  more: Partial<Omit<HintInput, 'seat' | 'before' | 'after' | 'events'>> = {},
): HintMessage[] {
  return hintsFor({
    seat,
    ...step,
    ledger: {},
    sentInMatch: new Set(),
    lineSentThisTurn: false,
    offer: noOffer,
    ...more,
  });
}
const concepts = (hs: readonly HintMessage[]): LedgerConcept[] => hs.map((h) => h.concept);
const done = (...cs: LedgerConcept[]): Ledger =>
  Object.fromEntries(cs.map((c) => [c, { shown: 0, done: true }]));

describe('L06 is not lost (clarity audit r2 H3)', () => {
  it('comes after the turn already had its line hint when the group completes now', () => {
    const s = roll(own(started(), 0, [1, 4]), 1, 2).after;
    const step = act(s, { type: 'BUY', by: 0 });
    expect(hints(step, 0, { lineSentThisTurn: true })).toEqual([
      { type: 'hint', concept: 'L06', params: { button: { cell: 1 } } },
    ]);
  });

  it('other line hints still wait for the next turn (D16)', () => {
    const s = own(started(), 0, [1, 3, 4]);
    const step = act(s, { type: 'BUILD', by: 0, cell: 1 });
    expect(hints(step, 0, { lineSentThisTurn: true })).toEqual([]);
  });

  it('comes when the turn starts for a seat that holds a full group and never saw it', () => {
    let s = own(started(), 1, [1, 3, 4]);
    s = roll(s, 1, 3).after;
    const step = act(s, { type: 'END_TURN', by: 0 });
    expect(step.events.some((e) => e.type === 'TURN_STARTED')).toBe(true);
    expect(concepts(hints(step, 1))).toEqual(['L06']);
    expect(hints(step, 1, { sentInMatch: new Set(['L06']) })).toEqual([]);
    expect(hints(step, 1, { ledger: done('L06') })).toEqual([]);
    expect(hints({ ...step, after: { ...step.after, lastRound: true } }, 1)).toEqual([]);
  });
});
