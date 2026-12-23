import { legalOptions, pendingDecisions } from '@rollisle/bots';
import type { SeatId } from '@rollisle/engine';
import { MAX_EVENTS_PER_MESSAGE, MAX_FRAME_BYTES, ServerMessage } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match, recentEvents } from './match.ts';
import {
  frameBytes,
  HISTORY_KEPT,
  historyMessage,
  keepRecent,
  type EventBatch,
} from './outbound.ts';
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
const TRADE_EVENTS = [...PRIVATE_EVENTS].filter((t) => t.startsWith('TRADE_'));

/** A bot match played for `steps` decisions; every batch the room would have pushed, in order. */
function played(seats: number, seed: number, steps: number): { m: Match; batches: EventBatch[] } {
  const rng = seededRng(seed);
  const order = Array.from({ length: seats }, (_, i) => `p${i}`);
  const m = Match.start(dealStart(matchSetup(seats), order, rng), rng);
  const batches: EventBatch[] = [];
  const drain = (): void => {
    for (const b of m.drainEvents()) if (b.events.length > 0) batches.push(b);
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
  return { m, batches };
}

const count = (b: readonly { events: readonly unknown[] }[]): number =>
  b.reduce((n, x) => n + x.events.length, 0);

describe('history for one who comes back (scenario audit r1 group 3 M1)', () => {
  it('a seat gets the last batches by seq as a valid message within the frame and count limits', () => {
    const { m, batches } = played(4, 21, 400);
    const msg = historyMessage(keepRecent(batches, HISTORY_KEPT), m.state, {
      kind: 'seat',
      seat: 0 as SeatId,
    });
    expect(msg).not.toBeNull();
    if (msg === null) return;
    expect(ServerMessage.safeParse(msg).success).toBe(true);
    expect(msg.seq).toBe(m.state.seq);
    expect(count(msg.batches)).toBeGreaterThan(0);
    expect(count(msg.batches)).toBeLessThanOrEqual(MAX_EVENTS_PER_MESSAGE);
    expect(frameBytes(msg)).toBeLessThanOrEqual(MAX_FRAME_BYTES);
    // Seqs grow; the newest batch is the match's last one.
    const seqs = msg.batches.map((b) => b.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
    expect(seqs.at(-1)).toBe(batches.at(-1)?.seq);
  });

  it('a spectator history holds no private events; a seat sees no trade it is not part of', () => {
    const { m, batches } = played(5, 22, 600);
    const all = batches.flatMap((b) => b.events);
    expect(all.some((e) => PRIVATE_EVENTS.has(e.type))).toBe(true);
    const spectator = historyMessage(batches, m.state, { kind: 'spectator' });
    for (const b of spectator?.batches ?? [])
      for (const e of b.events) expect(PRIVATE_EVENTS.has(e.type), e.type).toBe(false);
    for (let seat = 0; seat < 5; seat++) {
      const own = historyMessage(batches, m.state, { kind: 'seat', seat: seat as SeatId });
      for (const b of own?.batches ?? [])
        for (const e of b.events) {
          if (!TRADE_EVENTS.includes(e.type)) continue;
          const p = e.payload as { from?: number; to?: number };
          expect(p.from === seat || p.to === seat, `${e.type} to seat ${seat}`).toBe(true);
        }
    }
  });

  it('nothing to send before any event', () => {
    const { m } = played(3, 23, 0);
    expect(historyMessage([], m.state, { kind: 'seat', seat: 0 as SeatId })).toBeNull();
  });

  it('keeps whole batches, the newest ones', () => {
    const b = (seq: number, n: number): { seq: number; events: number[] } => ({
      seq,
      events: Array.from({ length: n }, () => seq),
    });
    expect(keepRecent([b(1, 3), b(2, 2), b(3, 2)], 5).map((x) => x.seq)).toEqual([2, 3]);
    expect(keepRecent([b(1, 3)], 2)).toEqual([]);
  });

  it('after a restart the journal replay gives back the same batches', () => {
    const { m, batches } = played(3, 24, 300);
    const rebuilt = keepRecent(recentEvents(m.journal, HISTORY_KEPT), HISTORY_KEPT);
    expect(rebuilt).toEqual(keepRecent(batches, HISTORY_KEPT));
  });

  it('a journal that does not replay gives no history instead of throwing', () => {
    const { m } = played(3, 25, 50);
    expect(recentEvents(m.journal.slice(1), HISTORY_KEPT)).toEqual([]);
  });
});
