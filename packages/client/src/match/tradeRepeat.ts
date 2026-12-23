/**
 * Scenario audit r1 group 2 H1: the room refuses the same offer again (the same items, each cash sum within ±10%)
 * after the receiver rejected it or it ran out, until an item of it changes (server trade-gate.ts, edge-cases 13).
 * The room keeps the pair's last CLOSED_PER_PAIR closed offers (spec §25 З103, D363), and so does this mirror.
 * This mirrors that rule for this seat's own offers, so the draft can say so instead of a vague «later» toast. The
 * room stays the judge; after a reload this memory starts empty and only the toast is left.
 */
import { ProjectedEvent, type WireEvent } from '@rollisle/protocol';
import type { State } from '../board/model.ts';
import type { Bundle, Draft, Seat } from './trade.ts';

export interface ClosedOffer {
  readonly give: Bundle;
  readonly get: Bundle;
  /** The items as they were when the offer closed; the block holds while they read the same. */
  readonly items: string;
  /** False until the state after the closing events arrives: the room reads the items there. */
  readonly settled: boolean;
}

/** This seat's latest rejected or expired offers to each seat, by the receiver, oldest first. */
export type ClosedOffers = Readonly<Partial<Record<Seat, readonly ClosedOffer[]>>>;

/** As the room's trade gate (server trade-gate.ts): closed offers kept per pair. */
export const CLOSED_PER_PAIR = 8;

function itemsOf(state: State, from: Seat, to: Seat, give: Bundle, get: Bundle): string {
  const cells = [...give.cells, ...get.cells].map((c) => {
    const cell = state.cells[c];
    return `${c}:${cell?.owner ?? '-'}:${cell?.level ?? 0}:${cell?.mortgage === null ? 0 : 1}`;
  });
  const passes = [from, to].map(
    (seat) => state.seats.find((x) => x.seat === seat)?.jailPasses ?? 0,
  );
  return [...cells, ...passes].join('|');
}

const sameCells = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((c) => b.includes(c));

/** «Сума ±10%», measured from the closed offer's sum, as the room does. */
const near = (now: number, then: number): boolean => Math.abs(now - then) * 10 <= then;

const sameBundle = (a: Bundle, b: Bundle): boolean =>
  sameCells(a.cells, b.cells) && a.jailPass === b.jailPass && near(a.cash, b.cash);

/**
 * Remembers this seat's offers that the events reject or expire. `state` is the one held before the events (the
 * room sends a batch's events before its state), so it still has the offer.
 */
export function noteClosed(
  closed: ClosedOffers,
  state: State | null,
  me: Seat | null,
  events: readonly WireEvent[],
): ClosedOffers {
  if (state === null || me === null) return closed;
  let next = closed;
  for (const raw of events) {
    if (raw.type !== 'TRADE_REJECTED' && raw.type !== 'TRADE_EXPIRED') continue;
    const e = ProjectedEvent.safeParse(raw);
    if (!e.success || (e.data.type !== 'TRADE_REJECTED' && e.data.type !== 'TRADE_EXPIRED'))
      continue;
    const p = e.data.payload;
    if (p.from !== me) continue;
    const o = state.trades[p.offerId];
    if (o === undefined) continue;
    const c: ClosedOffer = {
      give: o.give,
      get: o.get,
      items: itemsOf(state, me, p.to, o.give, o.get),
      settled: false,
    };
    next = { ...next, [p.to]: [...(next[p.to] ?? []), c].slice(-CLOSED_PER_PAIR) };
  }
  return next;
}

/**
 * On every new state: an offer closed by the events just before takes its items from this state, as the room does;
 * an older one is forgotten once an item changed, as the room forgets it on the next offer to that seat.
 */
export function settleClosed(closed: ClosedOffers, state: State, me: Seat | null): ClosedOffers {
  if (me === null) return closed;
  let changed = false;
  const next: Partial<Record<Seat, readonly ClosedOffer[]>> = {};
  for (const [key, list] of Object.entries(closed)) {
    if (list === undefined) continue;
    const to = Number(key) as Seat;
    const kept: ClosedOffer[] = [];
    for (const c of list) {
      const items = itemsOf(state, me, to, c.give, c.get);
      if (c.settled && items === c.items) kept.push(c);
      else {
        changed = true;
        if (!c.settled) kept.push({ ...c, items, settled: true });
      }
    }
    if (kept.length > 0) next[to] = kept;
  }
  return changed ? next : closed;
}

/** Whether the room would refuse this draft as the same offer again. */
export function isRepeat(closed: ClosedOffers, state: State, d: Draft): boolean {
  return (closed[d.to] ?? []).some(
    (c) =>
      itemsOf(state, d.from, d.to, c.give, c.get) === c.items &&
      sameBundle(d.give, c.give) &&
      sameBundle(d.get, c.get),
  );
}
