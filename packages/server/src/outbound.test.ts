import { legalOptions, pendingDecisions } from '@rollisle/bots';
import type { DomainEvent, MatchState, SeatId, Viewer } from '@rollisle/engine';
import { MAX_EVENTS_PER_MESSAGE, MAX_FRAME_BYTES, ServerMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import {
  emergencyNotices,
  eventMessages,
  frameBytes,
  noticeMessages,
  stateMessage,
  timeoutNotice,
  type EventBatch,
} from './outbound.ts';
import { seededRng } from './rng.test-util.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** Event kinds a spectator never sees: role offers and picks, trades, auction passes. */
const PRIVATE_EVENTS = new Set([
  'AUCTION_PASSED',
  'ROLE_OFFERED',
  'ROLE_PICKED',
  'TRADE_OFFERED',
  'TRADE_COUNTERED',
  'TRADE_REJECTED',
  'TRADE_CANCELLED',
  'TRADE_EXPIRED',
  'TRADE_CLOSED',
]);
/** Keys of the server-only part (deck order, spare randomness, offer counter, auction passes). */
const HIDDEN_KEYS = ['deckOrder', 'spare', 'lastOfferId', 'passed', 'config'];

function keysOf(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) keysOf(x, out);
  else if (v !== null && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      keysOf(x, out);
    }
  return out;
}

interface Recorded {
  readonly viewer: Viewer;
  readonly messages: unknown[];
}

/** A full bot match; after every journaled action each viewer's messages are built as the room sends them. */
function recordMatch(seats: number, seed: number): { m: Match; views: Recorded[] } {
  const rng = seededRng(seed);
  const order = Array.from({ length: seats }, (_, i) => `p${i}`);
  const m = Match.start(dealStart(matchSetup(seats), order, rng), rng);
  const views: Recorded[] = [
    { viewer: { kind: 'spectator' }, messages: [] },
    ...Array.from({ length: seats }, (_, i) => ({
      viewer: { kind: 'seat' as const, seat: i as SeatId },
      messages: [] as unknown[],
    })),
  ];
  const flush = (): void => {
    const batches = m.drainEvents();
    for (const v of views) {
      for (const b of batches) v.messages.push(...eventMessages(b, m.state, v.viewer));
      v.messages.push(stateMessage(m.state, v.viewer));
    }
  };
  flush();
  const pick = seededRng(seed + 1000);
  let id = 0;
  for (let step = 0; step < 20_000 && m.state.status !== 'finished'; step++) {
    m.advance();
    flush();
    const s: MatchState = m.state;
    if (s.status === 'finished') break;
    if (step === 600 && !s.lastRound && !s.roundStart && s.status === 'playing') {
      m.applySystem({ type: 'SYS_TIME_LIMIT_REACHED' });
      flush();
      continue;
    }
    const p = pendingDecisions(s)[0];
    if (p === undefined) throw new Error(`stuck at seq ${s.seq}`);
    const legal = legalOptions(s, p.seat, p.decision);
    // Often anything legal, so trades, auctions and role picks all show up.
    const intent = pick.int(2) === 0 ? legal[pick.int(legal.length)] : legal[0];
    if (intent === undefined) throw new Error('no legal option');
    expect(m.submit(p.seat, uuid(++id), intent)).toMatchObject({ ok: true });
    flush();
  }
  expect(m.state.status).toBe('finished');
  return { m, views };
}

describe('outbound projection (#45)', () => {
  it.each([
    [3, 11],
    [5, 12],
  ])('%i seats: spectator traffic of a full match holds no hidden state', (seats, seed) => {
    const { m, views } = recordMatch(seats, seed);
    // The match really had private things to hide.
    const kinds = new Set(m.journal.map((e) => e.action.type));
    expect(kinds.has('PICK_ROLE')).toBe(true);
    const spectator = views[0];
    if (spectator === undefined) throw new Error('no spectator');
    for (const msg of spectator.messages) {
      expect(ServerMessage.safeParse(msg).success).toBe(true);
      const keys = keysOf(msg);
      for (const k of HIDDEN_KEYS)
        expect(keys.has(k), `${k} in ${JSON.stringify(msg)}`).toBe(false);
      const parsed = msg as { type: string; state?: MatchState; events?: { type: string }[] };
      if (parsed.type === 'state' && parsed.state !== undefined) {
        expect(parsed.state.trades).toEqual({});
        expect(typeof parsed.state.deck.drawPile).toBe('number');
        if (parsed.state.rolePick !== null)
          expect(parsed.state.rolePick).toEqual({ offers: {}, picks: {} });
      }
      for (const e of parsed.events ?? []) expect(PRIVATE_EVENTS.has(e.type), e.type).toBe(false);
    }
  });

  it('a seat sees only its own role offers and the trades it is a side of', () => {
    const { views } = recordMatch(4, 21);
    let ownOffers = 0;
    for (const v of views.slice(1)) {
      if (v.viewer.kind !== 'seat') continue;
      const me = v.viewer.seat;
      for (const msg of v.messages) {
        const parsed = msg as {
          type: string;
          state?: MatchState;
          events?: { type: string; payload: Record<string, unknown> }[];
        };
        if (parsed.type === 'state' && parsed.state !== undefined) {
          for (const o of Object.values(parsed.state.trades))
            expect(o.from === me || o.to === me).toBe(true);
          const offers = Object.keys(parsed.state.rolePick?.offers ?? {});
          expect(offers.every((s) => Number(s) === me)).toBe(true);
          expect(keysOf(parsed.state).has('lastOfferId')).toBe(false);
        }
        for (const e of parsed.events ?? []) {
          if (e.type === 'ROLE_OFFERED' || e.type === 'ROLE_PICKED') {
            expect(e.payload['seat']).toBe(me);
            ownOffers++;
          }
          if (e.type.startsWith('TRADE_') && e.type !== 'TRADE_ACCEPTED')
            expect(e.payload['from'] === me || e.payload['to'] === me).toBe(true);
        }
      }
    }
    expect(ownOffers).toBeGreaterThan(0);
  });

  it('more than 64 events of one seq go out as several messages with that seq', () => {
    const { m } = recordMatch(2, 31);
    const events: DomainEvent[] = Array.from({ length: 150 }, (_, i) => ({
      type: 'MONEY',
      payload: { from: 0, to: 1, amount: i + 1, cause: 'rent' },
    }));
    const batch: EventBatch = { seq: 77, events };
    const out = eventMessages(batch, m.state, { kind: 'spectator' });
    expect(out.map((x) => x.events.length)).toEqual([64, 64, 22]);
    for (const x of out) {
      expect(x.seq).toBe(77);
      expect(x.events.length).toBeLessThanOrEqual(MAX_EVENTS_PER_MESSAGE);
      expect(frameBytes(x)).toBeLessThanOrEqual(MAX_FRAME_BYTES);
      expect(ServerMessage.safeParse(x).success).toBe(true);
    }
    expect(out.flatMap((x) => x.events)).toEqual(events);
  });

  it('no events, no message', () => {
    const { m } = recordMatch(2, 32);
    expect(eventMessages({ seq: 1, events: [] }, m.state, { kind: 'spectator' })).toEqual([]);
  });
});

describe('notices (#174)', () => {
  const start = (seed: number): Match => {
    const rng = seededRng(seed);
    return Match.start(dealStart(matchSetup(2), ['p0', 'p1'], rng), rng);
  };

  it('role pick, roll and end timeouts map to their toast scope and seat', () => {
    const m = start(41);
    let before = m.state;
    const resolve = { type: 'SYS_ROLE_RESOLVE', randomPicks: {}, freeOrder: [] } as const;
    expect(timeoutNotice(before, resolve, 3)).toEqual({
      seq: 3,
      notice: { kind: 'timeout', scope: 'rolePick', seat: null },
      to: 'all',
    });
    for (const seat of [0, 1] as SeatId[]) {
      const role = m.state.rolePick?.offers[seat]?.[0];
      if (role === undefined) throw new Error('no offer');
      m.submit(seat, uuid(seat + 1), { type: 'PICK_ROLE', role });
    }
    m.advance();
    before = m.state;
    const seat = before.turn?.seat ?? null;
    expect(before.turn?.phase).toBe('preRoll');
    const roll = { type: 'SYS_TIMEOUT', scope: 'turnStep', turnId: 0 } as const;
    expect(timeoutNotice(before, roll, 5)?.notice).toEqual({
      kind: 'timeout',
      scope: 'roll',
      seat,
    });
    expect(
      timeoutNotice(
        { ...before, turn: before.turn && { ...before.turn, phase: 'postRoll' } },
        roll,
        5,
      )?.notice,
    ).toEqual({ kind: 'timeout', scope: 'end', seat });
    const buy = { type: 'SYS_TIMEOUT', scope: 'awaitBuy', turnId: 0 } as const;
    expect(timeoutNotice(before, buy, 5)?.notice).toMatchObject({ scope: 'buy', seat });
    expect(timeoutNotice(before, { type: 'SYS_AUCTION_CLOSE' }, 6)?.notice).toEqual({
      kind: 'timeout',
      scope: 'auction',
      seat: null,
    });
    expect(timeoutNotice(before, { type: 'SYS_TIME_LIMIT_REACHED' }, 7)).toBeNull();
  });

  it("an offer's expiry reaches only its two sides; emergency reaches everyone with 12 s", () => {
    const notices = [
      { seq: 4, notice: { kind: 'timeout', scope: 'offer', seat: 0 }, to: [0, 2] },
      ...emergencyNotices([{ seq: 5, events: [{ type: 'EMERGENCY_TIME', payload: {} }] }]),
    ] as const;
    const kinds = (v: Viewer): string[] => noticeMessages(notices, v).map((x) => x.notice.kind);
    expect(kinds({ kind: 'seat', seat: 0 })).toEqual(['timeout', 'emergency']);
    expect(kinds({ kind: 'seat', seat: 2 })).toEqual(['timeout', 'emergency']);
    expect(kinds({ kind: 'seat', seat: 1 })).toEqual(['emergency']);
    expect(kinds({ kind: 'spectator' })).toEqual(['emergency']);
    for (const msg of noticeMessages(notices, { kind: 'seat', seat: 0 }))
      expect(ServerMessage.safeParse(msg).success).toBe(true);
    expect(noticeMessages(notices, { kind: 'spectator' })[0]?.notice).toEqual({
      kind: 'emergency',
      sec: 12,
    });
  });
});
