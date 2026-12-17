/** #96: when a ledger hint is due and when a concept is learned (texts-v1 §3). */
import { createRulesetConfig, reduce } from '@rollisle/engine';
import type {
  Action,
  AuctionInterrupt,
  DomainEvent,
  MatchState,
  RoleId,
  RoomSettings,
  SeatId,
} from '@rollisle/engine';
import { describe, expect, it, vi } from 'vitest';
import { afterShown, hintsFor, learnedBy, type HintInput, type Ledger } from './hints.ts';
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
const seatEdit = (s: MatchState, seat: SeatId, edit: Partial<MatchState['seats'][number]>) => ({
  ...s,
  seats: s.seats.map((p) => (p.seat === seat ? { ...p, ...edit } : p)),
});
const role = (s: MatchState, seat: SeatId, r: RoleId): MatchState => seatEdit(s, seat, { role: r });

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

describe('hintsFor', () => {
  it('L01 comes with the first buy card, every hint matches the message schema', () => {
    const step = roll(started(), 1, 2);
    const hs = hints(step, 0);
    expect(concepts(hs)).toEqual(['L01']);
    for (const h of hs) expect(HintMessage.safeParse(h).success).toBe(true);
    expect(hints(step, 1)).toEqual([]);
  });

  it('a concept hints once per match and never after it is learned', () => {
    const step = roll(started(), 1, 2);
    expect(hints(step, 0, { sentInMatch: new Set(['L01']) })).toEqual([]);
    expect(hints(step, 0, { ledger: done('L01') })).toEqual([]);
  });

  it('L03 tells the payer and the receiver apart', () => {
    const step = roll(own(started(), 1, [3]), 1, 2);
    expect(hints(step, 0)).toContainEqual({
      type: 'hint',
      concept: 'L03',
      params: { side: 'payer' },
    });
    expect(hints(step, 1)).toEqual([
      { type: 'hint', concept: 'L03', params: { side: 'receiver' } },
    ]);
  });

  it('one line hint per turn; on-card hints are not counted', () => {
    const step = roll(own(started(), 1, [3]), 1, 2);
    expect(hints(step, 1, { lineSentThisTurn: true })).toEqual([]);
    const card = roll(started(), 1, 2);
    expect(concepts(hints(card, 0, { lineSentThisTurn: true }))).toEqual(['L01']);
  });

  it('L04: two of a group with the third at another seat, with the room’s offer button', () => {
    const s = roll(own(own(started(), 0, [1]), 1, [4]), 1, 2).after;
    const button: OfferButton = { kind: 'cash', target: 1, cell: 4, amount: 70 };
    const offer = vi.fn(() => button);
    const hs = hints(act(s, { type: 'BUY', by: 0 }), 0, { offer });
    expect(hs).toEqual([{ type: 'hint', concept: 'L04', params: { button } }]);
    expect(offer).toHaveBeenCalledWith(1, 4);
    expect(hints(act(s, { type: 'BUY', by: 0 }), 0)[0]).toEqual({
      type: 'hint',
      concept: 'L04',
      params: { button: null },
    });
  });

  it('L04 needs the third piece at an active seat', () => {
    let s = roll(own(own(started(), 0, [1]), 1, [4]), 1, 2).after;
    s = seatEdit(s, 1, { status: 'surrendered' });
    expect(hints(act(s, { type: 'BUY', by: 0 }), 0)).toEqual([]);
  });

  it('L06: a completed group, the basket on its cheapest buildable cell', () => {
    const s = roll(own(started(), 0, [1, 4]), 1, 2).after;
    const step = act(s, { type: 'BUY', by: 0 });
    expect(hints(step, 0)).toEqual([
      { type: 'hint', concept: 'L06', params: { button: { cell: 1 } } },
    ]);
    expect(learnedBy({ seat: 0, ...step }).sort()).toEqual(['L01', 'L04']);
  });

  it('L07 after a level, then the builder’s L14 with the discount it got', () => {
    const s = own(started(), 0, [1, 3, 4]);
    const step = act(s, { type: 'BUILD', by: 0, cell: 1 });
    expect(hints(step, 0)).toEqual([{ type: 'hint', concept: 'L07', params: { n: 2 } }]);
    // Level price 50, builder −15% = 42.5 → 43 paid: 7 cheaper.
    expect(hints(step, 0, { ledger: done('L07') })).toEqual([
      { type: 'hint', concept: 'L14', params: { role: 'builder', amount: 7 } },
    ]);
    expect(learnedBy({ seat: 0, ...step })).toContain('L06');
  });

  it('L08: short of cash for the buy card, the cheapest free property to mortgage', () => {
    let s = own(started(), 0, [9, 5]);
    s = seatEdit(s, 0, { cash: 50 });
    const hs = hints(roll(s, 1, 2), 0);
    expect(hs).toEqual([
      { type: 'hint', concept: 'L01', params: {} },
      { type: 'hint', concept: 'L08', params: { cell: 9, amount: 55 } },
    ]);
  });

  it('L14 financier: the extra from a mortgage, and a redemption without the fee', () => {
    const s = role(own(started(), 0, [9]), 0, 'financier');
    const m = act(s, { type: 'MORTGAGE', by: 0, cell: 9 });
    expect(hints(m, 0)).toEqual([
      { type: 'hint', concept: 'L14', params: { role: 'financier', amount: 11, redeem: false } },
    ]);
    expect(learnedBy({ seat: 0, ...m })).toEqual(['L08']);
    const r = act(m.after, { type: 'REDEEM', by: 0, cell: 9 });
    expect(hints(r, 0)).toEqual([
      { type: 'hint', concept: 'L14', params: { role: 'financier', amount: 11, redeem: true } },
    ]);
  });

  it('L14 traveler: the extra on passing «Старт»', () => {
    const s = seatEdit(role(started(), 0, 'traveler'), 0, { position: 30 });
    const hs = hints(roll(s, 1, 2), 0);
    expect(hs).toContainEqual({
      type: 'hint',
      concept: 'L14',
      params: { role: 'traveler', amount: 30 },
    });
  });

  it('L14 logist: the bonus on infrastructure rent', () => {
    const step = roll(own(started(), 1, [5]), 2, 3);
    // 30 × 1.25 = 37.5 → 38: 8 more.
    expect(hints(step, 1, { ledger: done('L03') })).toEqual([
      { type: 'hint', concept: 'L14', params: { role: 'logist', amount: 8 } },
    ]);
  });

  it('L14 auctioneer: the discount on a won auction', () => {
    const s = role(started(), 0, 'auctioneer');
    const au: AuctionInterrupt = {
      kind: 'auction',
      cell: 9,
      reason: 'declined',
      nominal: 110,
      minBid: 11,
      maxBid: null,
      high: { seat: 0, bid: 100 },
      passed: [],
      eligible: [0, 1],
      mortgaged: false,
      proceedsTo: { kind: 'bank' },
    };
    const step: Step = {
      before: { ...s, interrupts: [au] },
      after: own(s, 0, [9]),
      events: [{ type: 'AUCTION_CLOSED', payload: { cell: 9, winner: 0, amount: 90 } }],
    };
    expect(hints(step, 0)).toEqual([
      { type: 'hint', concept: 'L14', params: { role: 'auctioneer', amount: 10 } },
    ]);
  });

  it('L14 negotiator: an offer right after a rejection, as the room reports it', () => {
    const s = role(started(), 0, 'negotiator');
    const step: Step = {
      before: s,
      after: s,
      events: [{ type: 'TRADE_OFFERED', payload: { offerId: 2, from: 0, to: 1 } }],
    };
    expect(hints(step, 0)).toEqual([]);
    expect(hints(step, 0, { signals: { offerAfterReject: true } })).toEqual([
      { type: 'hint', concept: 'L14', params: { role: 'negotiator' } },
    ]);
    expect(concepts(hints(step, 1))).toEqual(['L05']);
  });

  it('L02 on the card while an auction is open; no line hint then', () => {
    const s = started();
    const au: AuctionInterrupt = {
      kind: 'auction',
      cell: 9,
      reason: 'declined',
      nominal: 110,
      minBid: 11,
      maxBid: null,
      high: null,
      passed: [],
      eligible: [0, 1],
      mortgaged: false,
      proceedsTo: { kind: 'bank' },
    };
    const step: Step = {
      before: s,
      after: { ...s, interrupts: [au] },
      events: [
        { type: 'GLOBAL_DRAWN', payload: { card: 'G1' } },
        {
          type: 'AUCTION_OPENED',
          payload: { cell: 9, reason: 'declined', minBid: 11, maxBid: null },
        },
      ],
    };
    expect(concepts(hints(step, 1))).toEqual(['L02']);
  });

  it('L09 on the card in the own debt; L13 and L15 reach every seat', () => {
    const s = started();
    const debt: Step = {
      before: s,
      after: {
        ...s,
        interrupts: [
          {
            kind: 'debt',
            debtor: 0,
            creditor: { kind: 'bank' },
            amount: 100,
            cause: 'tax',
            resume: { kind: 'postRoll' },
          },
        ],
      },
      events: [
        { type: 'DEBT_OPENED', payload: { debtor: 0, creditor: null, amount: 100, cause: 'tax' } },
        { type: 'GLOBAL_DRAWN', payload: { card: 'G1' } },
      ],
    };
    expect(concepts(hints(debt, 0))).toEqual(['L09']);
    // Seat 1 is not the debtor: its line hint still shows.
    expect(concepts(hints(debt, 1))).toEqual(['L13']);
    const last: Step = {
      before: s,
      after: s,
      events: [{ type: 'LAST_ROUND', payload: { endsAfterRound: 9 } }],
    };
    expect(concepts(hints(last, 0))).toEqual(['L15']);
    expect(concepts(hints(last, 1))).toEqual(['L15']);
  });

  it('L10, L11, L12 and L16', () => {
    const s = own(started(), 0, [1, 3, 4]);
    const fair: Step = {
      before: s,
      after: seatEdit(s, 0, { position: 16 }),
      events: [{ type: 'MOVED', payload: { seat: 0, from: 13, to: 16, steps: 3 } }],
    };
    expect(hints(fair, 0)).toEqual([
      { type: 'hint', concept: 'L11', params: { button: { cell: 1 } } },
    ]);
    const jailed: Step = {
      before: s,
      after: s,
      events: [{ type: 'JAILED', payload: { seat: 0 } }],
    };
    expect(concepts(hints(jailed, 0))).toEqual(['L10']);
    const infra: Step = {
      before: s,
      after: own(s, 0, [5]),
      events: [{ type: 'PROPERTY_BOUGHT', payload: { seat: 0, cell: 5, price: 180 } }],
    };
    expect(concepts(hints(infra, 0))).toEqual(['L12']);
    const quiet: Step = { before: s, after: s, events: [] };
    expect(concepts(hints(quiet, 0, { signals: { zapasStarted: true } }))).toEqual(['L16']);
  });
});

describe('hintsFor edge cases (review)', () => {
  it('L14 auctioneer when its own bid closes the auction', () => {
    let s = roll(role(started(), 0, 'auctioneer'), 1, 2).after;
    s = act(s, { type: 'DECLINE_BUY', by: 0 }).after;
    s = act(s, { type: 'AUCTION_PASS', by: 1 }).after;
    const step = act(s, { type: 'BID', by: 0, amount: 70, expectedHigh: null });
    expect(step.events.some((e) => e.type === 'AUCTION_CLOSED')).toBe(true);
    // 70 − 10% = 63 paid: 7 cheaper.
    expect(hints(step, 0, { ledger: done('L01') })).toContainEqual({
      type: 'hint',
      concept: 'L14',
      params: { role: 'auctioneer', amount: 7 },
    });
  });

  it('L14 builder over a basket of levels', () => {
    const s = own(started(), 0, [1, 3, 4]);
    const step = act(s, { type: 'BUILD_BASKET', by: 0, cells: [1, 3] });
    // 2 × (50 − 43) = 14.
    expect(hints(step, 0, { ledger: done('L07') })).toEqual([
      { type: 'hint', concept: 'L14', params: { role: 'builder', amount: 14 } },
    ]);
  });

  it('no L04 in the last round, when trades are closed', () => {
    let s = roll(own(own(started(), 0, [1]), 1, [4]), 1, 2).after;
    s = { ...s, lastRound: true };
    expect(concepts(hints(act(s, { type: 'BUY', by: 0 }), 0))).toEqual([]);
  });

  it('a seat that left the match gets no hints', () => {
    const s = seatEdit(started(), 1, { status: 'surrendered' });
    const step: Step = {
      before: s,
      after: s,
      events: [{ type: 'LAST_ROUND', payload: { endsAfterRound: 9 } }],
    };
    expect(hints(step, 1)).toEqual([]);
  });

  it('L05 on a counter-offer and on the first tap «Обмін»; L08 when a level is short of cash', () => {
    const s = own(started(), 0, [9]);
    const counter: Step = {
      before: s,
      after: s,
      events: [{ type: 'TRADE_COUNTERED', payload: { offerId: 3, replaces: 2, from: 1, to: 0 } }],
    };
    expect(concepts(hints(counter, 0))).toEqual(['L05']);
    const quiet: Step = { before: s, after: s, events: [] };
    expect(concepts(hints(quiet, 0, { signals: { tradeOpened: true } }))).toEqual(['L05']);
    expect(hints(quiet, 0, { signals: { levelShort: true } })).toEqual([
      { type: 'hint', concept: 'L08', params: { cell: 9, amount: 55 } },
    ]);
  });
});

describe('ledger progress', () => {
  it('concepts learned by shows reach done; the others only by an action', () => {
    expect(afterShown(undefined, 'L03')).toEqual({ shown: 1, done: false });
    expect(afterShown({ shown: 1, done: false }, 'L03')).toEqual({ shown: 2, done: true });
    expect(afterShown(undefined, 'L15')).toEqual({ shown: 1, done: true });
    expect(afterShown({ shown: 5, done: false }, 'L06')).toEqual({ shown: 6, done: false });
    expect(afterShown({ shown: 0, done: true }, 'L06').done).toBe(true);
  });

  it('a level bought on «Ярмарок» learns L11', () => {
    const s = seatEdit(own(started(), 0, [1, 3, 4]), 0, { fairDiscountThisTurn: true });
    const step = act(s, { type: 'BUILD', by: 0, cell: 1 });
    expect(learnedBy({ seat: 0, ...step }).sort()).toEqual(['L04', 'L06', 'L11']);
  });
});
