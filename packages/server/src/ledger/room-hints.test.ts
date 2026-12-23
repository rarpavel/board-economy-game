/** #96: which person gets which hint, the D154 budget, learning and batched writes; the L04 button. */
import { createRulesetConfig, reduce } from '@rollisle/engine';
import type { Action, DomainEvent, MatchState, SeatId } from '@rollisle/engine';
import { HINT_BUDGET_MS, type Ledger } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from '../deal.ts';
import { Match } from '../match.ts';
import { seededRng } from '../rng.test-util.ts';
import { RoomTimers } from '../timers.ts';
import { offerButton } from './offer.ts';
import { RoomHints, type HintSeat } from './room-hints.ts';
import type { LedgerRow, LedgerStore } from './store.ts';

interface Step {
  readonly before: MatchState;
  readonly after: MatchState;
  readonly events: readonly DomainEvent[];
}

function apply(s: MatchState | null, a: Record<string, unknown>): Step {
  const r = reduce(s as MatchState, { ...a, seq: (s?.seq ?? 0) + 1 } as unknown as Action);
  if (!r.ok) throw new Error(`${String(a['type'])}: ${r.error}`);
  return { before: s as MatchState, after: r.state, events: r.events };
}

/** 3 seats after the role pick, seat 0 to roll. */
function started(): MatchState {
  const config = createRulesetConfig(40, 3);
  const settings = matchSetup(3, {}).settings;
  let s = apply(null, {
    type: 'SYS_START',
    by: 'system',
    config,
    settings,
    seatOrder: ['p0', 'p1', 'p2'],
    deckOrder: config.deck.map((c) => c.id),
    globalMiniOrder: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
  }).after;
  const offers = {
    0: ['builder', 'auctioneer'],
    1: ['logist', 'auctioneer'],
    2: ['traveler', 'auctioneer'],
  };
  s = apply(s, { type: 'SYS_ROLE_OFFERS', by: 'system', offers }).after;
  return apply(s, {
    type: 'SYS_ROLE_RESOLVE',
    by: 'system',
    randomPicks: { 0: 'builder', 1: 'logist', 2: 'traveler' },
    freeOrder: ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'],
  }).after;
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
  });

class FakeStore implements LedgerStore {
  readonly saved: LedgerRow[][] = [];
  ledgers = new Map<string, Ledger>();
  load(ids: readonly string[]): Promise<Map<string, Ledger>> {
    return Promise.resolve(new Map(ids.map((id) => [id, this.ledgers.get(id) ?? {}])));
  }
  save(rows: readonly LedgerRow[]): Promise<void> {
    this.saved.push([...rows]);
    return Promise.resolve();
  }
}

const people: HintSeat[] = [
  { seat: 0, userId: 'u0', hints: true },
  { seat: 1, userId: 'u1', hints: true },
];

function hints(
  seats: readonly HintSeat[] = people,
  store: LedgerStore | null = null,
  mandatory = false,
): RoomHints {
  return new RoomHints(seats, {
    mandatory,
    store,
    tradeCooldownMs: 20_000,
    onError: (e) => {
      throw e;
    },
  });
}

const noOffer = () => null;

describe('RoomHints', () => {
  it('a hint goes to its own seat only; seats without a person get none', () => {
    const step = roll(own(started(), 1, [3]), 1, 2);
    const r = hints().observe(step.before, step.after, step.events, 0, noOffer);
    expect(r.sends.get(0)?.map((h) => h.concept)).toEqual(['L03']);
    expect(r.sends.get(1)?.map((h) => h.concept)).toEqual(['L03']);
    expect(r.sends.has(2)).toBe(false);
  });

  it('the 5 s budget only when a line hint goes to the seat the match waits on', () => {
    // Seat 0 pays rent and keeps the turn: its line hint delays its next timer.
    const rent = roll(own(started(), 1, [3]), 1, 2);
    expect(hints().observe(rent.before, rent.after, rent.events, 0, noOffer).budgetMs).toBe(
      HINT_BUDGET_MS,
    );
    // Only the receiver (not to move) gets a line hint: no budget.
    const onlyReceiver = hints([{ seat: 1, userId: 'u1', hints: true }]);
    expect(onlyReceiver.observe(rent.before, rent.after, rent.events, 0, noOffer).budgetMs).toBe(0);
    // An on-card hint (L01) adds nothing.
    const card = roll(started(), 1, 2);
    const r = hints().observe(card.before, card.after, card.events, 0, noOffer);
    expect(r.sends.get(0)?.map((h) => h.concept)).toEqual(['L01']);
    expect(r.budgetMs).toBe(0);
  });

  it('«Підказки» off: no hints and no budget, unless the preset makes them mandatory', () => {
    const off: HintSeat[] = [{ seat: 0, userId: 'u0', hints: false }];
    const step = roll(own(started(), 1, [3]), 1, 2);
    const r = hints(off).observe(step.before, step.after, step.events, 0, noOffer);
    expect(r.sends.size).toBe(0);
    expect(r.budgetMs).toBe(0);
    const forced = hints(off, null, true).observe(step.before, step.after, step.events, 0, noOffer);
    expect(forced.sends.get(0)?.map((h) => h.concept)).toEqual(['L03']);
  });

  it('no hint to a seat that is not at the table; a rejoin can turn hints off', () => {
    const step = roll(own(started(), 1, [3]), 1, 2);
    const away = hints().observe(step.before, step.after, step.events, 0, noOffer, (x) => x !== 0);
    expect(away.sends.has(0)).toBe(false);
    expect(away.budgetMs).toBe(0);
    const h = hints();
    h.setHints(1, false);
    expect(h.observe(step.before, step.after, step.events, 0, noOffer).sends.has(1)).toBe(false);
  });

  it('a hint is sent once per match; learning is kept with hints off; rows are written when a turn starts', async () => {
    const store = new FakeStore();
    const h = hints([{ seat: 0, userId: 'u0', hints: false }], store);
    const card = roll(started(), 1, 2);
    h.observe(card.before, card.after, card.events, 0, noOffer);
    const buy = apply(card.after, { type: 'BUY', by: 0 });
    h.observe(buy.before, buy.after, buy.events, 0, noOffer);
    expect(store.saved).toEqual([]);
    const end = apply(buy.after, { type: 'END_TURN', by: 0 });
    h.observe(end.before, end.after, end.events, 0, noOffer);
    await h.flush();
    expect(store.saved).toEqual([[{ userId: 'u0', concept: 'L01', shown: 0, done: true }]]);
  });

  it('shows are counted and written; a stored ledger silences what is learned', async () => {
    const store = new FakeStore();
    store.ledgers.set('u1', { L03: { shown: 2, done: true } });
    const h = hints(people, store);
    await h.load();
    const step = roll(own(started(), 1, [3]), 1, 2);
    const r = h.observe(step.before, step.after, step.events, 0, noOffer);
    expect(r.sends.has(1)).toBe(false);
    const again = h.observe(step.before, step.after, step.events, 0, noOffer);
    expect(again.sends.size).toBe(0);
    await h.flush();
    expect(store.saved.flat()).toEqual([{ userId: 'u0', concept: 'L03', shown: 1, done: false }]);
  });

  it('the negotiator’s L14 when it offers again right after a rejection', () => {
    const s = {
      ...started(),
      seats: started().seats.map((p) => (p.seat === 0 ? { ...p, role: 'negotiator' as const } : p)),
    };
    const h = hints([{ seat: 0, userId: 'u0', hints: true }]);
    const rejected: DomainEvent[] = [
      { type: 'TRADE_REJECTED', payload: { offerId: 1, from: 0, to: 1 } },
    ];
    h.observe(s, s, rejected, 1_000, noOffer);
    const offered: DomainEvent[] = [
      { type: 'TRADE_OFFERED', payload: { offerId: 2, from: 0, to: 1 } },
    ];
    const r = h.observe(s, s, offered, 5_000, noOffer);
    expect(r.sends.get(0)).toEqual([
      { type: 'hint', concept: 'L14', params: { role: 'negotiator' } },
    ]);
  });
});

describe('offerButton (D245)', () => {
  const s = own(own(started(), 0, [1, 3]), 1, [4]);

  it('a person is offered the nominal', () => {
    expect(offerButton(s, 0, 1, 4, null)).toEqual({ kind: 'cash', target: 1, cell: 4, amount: 70 });
  });

  it('a bot is offered the least it accepts', () => {
    const table = { humans: [0 as SeatId], newcomers: [0 as SeatId] };
    expect(offerButton(s, 0, 1, 4, { level: 'easy', table })).toEqual({
      kind: 'cash',
      target: 1,
      cell: 4,
      amount: 84,
    });
  });

  it('no button when the bot takes neither cash nor a swap', () => {
    // Spec §25 З100 (D360): the medium bot sells to a person too, but not to a seat that holds a full group.
    const table = { humans: [0 as SeatId], newcomers: [] };
    expect(offerButton(own(s, 0, [9, 10, 11]), 0, 1, 4, { level: 'medium', table })).toBeNull();
  });
});

describe('RoomTimers hint budget (D154)', () => {
  it('the next decision timer starts 5 s later', () => {
    const rng = seededRng(1);
    const setup = matchSetup(2, {});
    const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
    // Past the role pick, to the first turn step.
    const pick = new RoomTimers(setup.settings, 0, setup.timing);
    pick.sync(m.state, 0);
    const due = pick.due(m.state, 60_000, rng);
    if (due === null) throw new Error('no role resolve');
    m.applySystem(due);
    m.advance();
    expect(m.state.turn?.phase).toBe('preRoll');
    const plain = new RoomTimers(setup.settings, 0, setup.timing);
    const held = new RoomTimers(setup.settings, 0, setup.timing);
    plain.sync(m.state, 0);
    held.sync(m.state, 0, [], HINT_BUDGET_MS);
    const at = (t: RoomTimers) => t.deadlines()[0]?.at ?? 0;
    expect(at(held) - at(plain)).toBe(HINT_BUDGET_MS);
  });
});
