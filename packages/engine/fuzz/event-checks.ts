/**
 * Checks of the domain events of one accepted action (#151; engine-draft v9 §0, §7; D84). Shared by the golden
 * replay test (conformance/events.test.ts) and the fuzz (fuzz/events.test.ts). Throws an Error naming the rule.
 */
import { projectEvents } from '../src/events.ts';
import type { Viewer } from '../src/project.ts';
import type { DomainEvent, DomainEventType } from '../src/types/events.ts';
import type { MatchState } from '../src/types/state.ts';

/** Events visible only to some viewers (§7). */
const TRADE_PRIVATE = new Set<DomainEventType>([
  'TRADE_OFFERED',
  'TRADE_COUNTERED',
  'TRADE_REJECTED',
  'TRADE_CANCELLED',
  'TRADE_EXPIRED',
  'TRADE_CLOSED',
]);

/** Payload keys that only a side of the offer may see (offer ids count every offer, §7). */
function hasOfferId(x: unknown): boolean {
  if (Array.isArray(x)) return x.some(hasOfferId);
  if (typeof x !== 'object' || x === null) return false;
  return Object.entries(x).some(([k, v]) => k === 'offerId' || k === 'replaces' || hasOfferId(v));
}

function fail(rule: string, detail: string): never {
  throw new Error(`event rule ${rule}: ${detail}`);
}

/** Integer-only JSON, as the wire requires (AGENTS.md: no floats). */
function integerJson(x: unknown): boolean {
  if (typeof x === 'number') return Number.isSafeInteger(x);
  if (Array.isArray(x)) return x.every(integerJson);
  if (typeof x === 'object' && x !== null) return Object.values(x).every(integerJson);
  return typeof x === 'string' || typeof x === 'boolean' || x === null;
}

/**
 * 1. Money events explain every cash change: prev cash + money in − money out = next cash, per seat.
 * 2. Payloads are integer-only JSON with a positive MONEY amount.
 */
export function checkEvents(
  prev: MatchState | null,
  next: MatchState,
  events: readonly DomainEvent[],
): void {
  for (const e of events) {
    if (!integerJson(e)) fail('integer-json', JSON.stringify(e));
    if (e.type === 'MONEY' && e.payload.amount <= 0) fail('money-positive', JSON.stringify(e));
  }
  if (prev === null) return;
  const cash = prev.seats.map((p) => p.cash);
  for (const e of events) {
    if (e.type !== 'MONEY') continue;
    const { from, to, amount } = e.payload;
    if (from !== null) cash[from] = (cash[from] ?? 0) - amount;
    if (to !== null) cash[to] = (cash[to] ?? 0) + amount;
  }
  next.seats.forEach((p, i) => {
    if (cash[i] !== p.cash) fail('money-explains-cash', `seat ${i}: ${cash[i]} != ${p.cash}`);
  });
}

/** 3. The projected events of `viewer` carry nothing the state projection hides (§7, D84). */
export function checkEventProjection(
  next: MatchState,
  events: readonly DomainEvent[],
  viewer: Viewer,
): void {
  const me = viewer.kind === 'seat' ? viewer.seat : null;
  const auctioneer = me !== null && next.seats[me]?.role === 'auctioneer';
  const seen = projectEvents(events, next, viewer);
  for (const e of seen) {
    if (e.type === 'AUCTION_PASSED' && !auctioneer && e.payload.seat !== me) {
      fail('passes-hidden', JSON.stringify(e));
    }
    if ((e.type === 'ROLE_OFFERED' || e.type === 'ROLE_PICKED') && e.payload.seat !== me) {
      fail('role-hidden', JSON.stringify(e));
    }
    if (TRADE_PRIVATE.has(e.type)) {
      const p = e.payload as { from: number; to: number };
      if (p.from !== me && p.to !== me) fail('trade-hidden', JSON.stringify(e));
    } else if (hasOfferId(e.payload)) fail('offer-id-public', JSON.stringify(e));
    // No public payload names deck contents beyond the one card drawn.
    if (Object.keys(e.payload).some((k) => /deck|order|pile|passed|picks|offers/i.test(k))) {
      fail('hidden-key', JSON.stringify(e));
    }
  }
  // Nothing public is dropped: the projection removes only the private kinds.
  const kept = new Set(seen);
  for (const e of events) {
    const isPrivate =
      e.type === 'AUCTION_PASSED' ||
      e.type === 'ROLE_OFFERED' ||
      e.type === 'ROLE_PICKED' ||
      TRADE_PRIVATE.has(e.type);
    if (!isPrivate && !kept.has(e)) fail('public-kept', JSON.stringify(e));
  }
}

export function viewersOf(s: MatchState): Viewer[] {
  return [{ kind: 'spectator' }, ...s.seats.map((p) => ({ kind: 'seat', seat: p.seat }) as const)];
}
