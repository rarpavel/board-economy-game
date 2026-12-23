import { legalOptions, pendingDecisions } from '@rollisle/bots';
import type { DomainEvent, SeatId } from '@rollisle/engine';
import { MAX_EVENTS_PER_MESSAGE, MAX_FRAME_BYTES, ServerMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match, recentEvents } from './match.ts';
import { frameBytes, HISTORY_KEPT, historyMessage } from './outbound.ts';
import { seededRng } from './rng.test-util.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** Event kinds a spectator never sees (as in outbound.test.ts). */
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

/** A bot match played for `steps` decisions; every event the room would have pushed, in order. */
function played(seats: number, seed: number, steps: number): { m: Match; events: DomainEvent[] } {
  const rng = seededRng(seed);
  const order = Array.from({ length: seats }, (_, i) => `p${i}`);
  const m = Match.start(dealStart(matchSetup(seats), order, rng), rng);
  const events: DomainEvent[] = [];
  const drain = (): void => {
    for (const b of m.drainEvents()) events.push(...b.events);
  };
  drain();
  const pick = seededRng(seed + 1000);
  let id = 0;
  for (let step = 0; step < steps && m.state.status !== 'finished'; step++) {
    m.advance();
    drain();
    const p = pendingDecisions(m.state)[0];
    if (p === undefined) break;
    const legal = legalOptions(m.state, p.seat, p.decision);
    const intent = pick.int(2) === 0 ? legal[pick.int(legal.length)] : legal[0];
    if (intent === undefined) break;
    expect(m.submit(p.seat, uuid(++id), intent)).toMatchObject({ ok: true });
    drain();
  }
  return { m, events };
}

describe('history for one who comes back (scenario audit r1 group 3 M1)', () => {
  it('a seat gets the last events as a valid message within the frame and count limits', () => {
    const { m, events } = played(4, 21, 400);
    const msg = historyMessage(events.slice(-HISTORY_KEPT), m.state, {
      kind: 'seat',
      seat: 0 as SeatId,
    });
    expect(msg).not.toBeNull();
    if (msg === null) return;
    expect(ServerMessage.safeParse(msg).success).toBe(true);
    expect(msg.seq).toBe(m.state.seq);
    expect(msg.events.length).toBeGreaterThan(0);
    expect(msg.events.length).toBeLessThanOrEqual(MAX_EVENTS_PER_MESSAGE);
    expect(frameBytes(msg)).toBeLessThanOrEqual(MAX_FRAME_BYTES);
    // The newest event comes last, as in `events`.
    expect(msg.events[msg.events.length - 1]?.type).toBe(events[events.length - 1]?.type);
  });

  it('a spectator history holds no private events', () => {
    const { m, events } = played(5, 22, 600);
    expect(events.some((e) => PRIVATE_EVENTS.has(e.type))).toBe(true);
    const msg = historyMessage(events, m.state, { kind: 'spectator' });
    for (const e of msg?.events ?? []) expect(PRIVATE_EVENTS.has(e.type), e.type).toBe(false);
  });

  it('nothing to send before any event', () => {
    const { m } = played(3, 23, 0);
    expect(historyMessage([], m.state, { kind: 'seat', seat: 0 as SeatId })).toBeNull();
  });

  it('after a restart the journal replay gives back the same last events', () => {
    const { m, events } = played(3, 24, 300);
    const rebuilt = recentEvents(m.journal, HISTORY_KEPT);
    expect(rebuilt).toEqual(events.slice(-HISTORY_KEPT));
  });
});
