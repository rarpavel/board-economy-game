/**
 * Code audit r3 rules M1 (spec §25 З191, D451; ux-spec-v2 «Відхилено / минув час»): the room refuses a new offer to
 * the same seat for 20 s after that seat rejected this seat's offer or it ran out, and for 5 s after this seat
 * cancelled its own (D25, D362; server trade-gate.ts). This mirrors it so «Надіслати» counts down instead of sending
 * into a refusal. The room stays the judge; the count starts when the events arrive, and after a reload it is empty.
 */
import { ProjectedEvent, type WireEvent } from '@rollisle/protocol';
import type { State } from '../board/model.ts';
import type { Seat } from './trade.ts';

/** D25: after a rejection or a run-out offer. */
export const CLOSED_WAIT_MS = 20_000;
/** D362: after this seat cancelled its own offer. */
export const CANCEL_WAIT_MS = 5000;

/** A wait this seat's events started: its length, and the seq of the batch that started it. */
export interface TradeWait {
  readonly ms: number;
  readonly seq: number;
}

/** By the receiver of this seat's closed offer. */
export type TradeWaits = Readonly<Partial<Record<Seat, TradeWait>>>;

/**
 * The waits that `events` (batch `seq`) start for this seat's offers. `state` is the one held before the events, as
 * the room reads it: the negotiator waits for nothing (spec §9), nor does a debtor in its own debt phase (D48).
 */
export function noteWaits(
  waits: TradeWaits,
  state: State | null,
  me: Seat | null,
  events: readonly WireEvent[],
  seq: number,
): TradeWaits {
  if (state === null || me === null) return waits;
  if (state.seats.find((x) => x.seat === me)?.role === 'negotiator') return waits;
  const top = state.interrupts.at(-1);
  if (top?.kind === 'debt' && top.debtor === me) return waits;
  let next = waits;
  for (const raw of events) {
    if (
      raw.type !== 'TRADE_REJECTED' &&
      raw.type !== 'TRADE_EXPIRED' &&
      raw.type !== 'TRADE_CANCELLED'
    )
      continue;
    const e = ProjectedEvent.safeParse(raw);
    if (
      !e.success ||
      (e.data.type !== 'TRADE_REJECTED' &&
        e.data.type !== 'TRADE_EXPIRED' &&
        e.data.type !== 'TRADE_CANCELLED')
    )
      continue;
    const p = e.data.payload;
    if (p.from !== me) continue;
    const ms = e.data.type === 'TRADE_CANCELLED' ? CANCEL_WAIT_MS : CLOSED_WAIT_MS;
    // Two closes in one batch: the longer wait holds, as in the room.
    const same = next[p.to];
    next = { ...next, [p.to]: { ms: same?.seq === seq ? Math.max(same.ms, ms) : ms, seq } };
  }
  return next;
}

/** By the receiver: the seq of the latest batch in which this seat's offer or counter to it opened. */
export type SentOffers = Readonly<Partial<Record<Seat, number>>>;

/** This seat's offers and counters that `events` (batch `seq`) opened: the room took the draft. */
export function noteSent(
  sent: SentOffers,
  me: Seat | null,
  events: readonly WireEvent[],
  seq: number,
): SentOffers {
  if (me === null) return sent;
  let next = sent;
  for (const raw of events) {
    if (raw.type !== 'TRADE_OFFERED' && raw.type !== 'TRADE_COUNTERED') continue;
    const e = ProjectedEvent.safeParse(raw);
    if (!e.success || (e.data.type !== 'TRADE_OFFERED' && e.data.type !== 'TRADE_COUNTERED'))
      continue;
    if (e.data.payload.from !== me) continue;
    next = { ...next, [e.data.payload.to]: seq };
  }
  return next;
}

/** When the waits seen on this device end; kept outside the panel, so a remount does not start them over. */
export interface WaitClock {
  ends: Map<Seat, { seq: number; at: number }>;
}

export function newWaitClock(): WaitClock {
  return { ends: new Map() };
}

/**
 * When each wait ends on this device's clock: a wait is timed from the first time it is seen (`now`). A cancel never
 * shortens a longer wait that still runs, as in the room.
 */
export function waitEnds(
  waits: TradeWaits,
  ends: ReadonlyMap<Seat, { readonly seq: number; readonly at: number }>,
  now: number,
): Map<Seat, { seq: number; at: number }> {
  const out = new Map<Seat, { seq: number; at: number }>();
  for (const [key, w] of Object.entries(waits)) {
    if (w === undefined) continue;
    const to = Number(key) as Seat;
    const was = ends.get(to);
    if (was !== undefined && was.seq === w.seq) out.set(to, was);
    else out.set(to, { seq: w.seq, at: Math.max(was?.at ?? 0, now + w.ms) });
  }
  return out;
}
