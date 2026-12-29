/**
 * What one viewer receives (engine-draft v9 §7; spec v9 §16 D83, D84; ADR 0003 §5). The room keeps the whole match
 * server-side and syncs no Colyseus schema state: the public part a client sees is exactly `project(state, viewer)`
 * and `projectEvents(...)`, built here per viewer and checked against the protocol schemas before it is sent. Deck
 * order, spare randomness, auction passes, others' trade offers and role picks stay in the server-only part (the
 * engine state and the journal).
 */
import { project, projectEvents } from '@rollisle/engine';
import { DECISION_CAP_SEC } from '@rollisle/bots';
import type { DomainEvent, MatchState, SeatId, Viewer } from '@rollisle/engine';
import {
  MAX_EVENTS_PER_MESSAGE,
  MAX_FRAME_BYTES,
  ProjectedEvent,
  ProjectedState,
  type ServerMessage,
  type TimeoutNoticeScope,
  type WireEvent,
} from '@rollisle/protocol';
import type { SystemPayload } from './match.ts';

/** Wire messages built from engine values, which are deeply readonly. */
type DeepReadonly<T> = T extends (infer E)[]
  ? readonly DeepReadonly<E>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;
export type Outgoing = DeepReadonly<ServerMessage>;
/** Built from parsed (mutable) wire events, so it needs no readonly mapping. */
export type EventsMessage = Extract<ServerMessage, { type: 'events' }>;

/** Events journaled at one seq. */
export interface EventBatch {
  readonly seq: number;
  readonly events: readonly DomainEvent[];
}

const utf8 = new TextEncoder();

export function frameBytes(msg: unknown): number {
  return utf8.encode(JSON.stringify(msg)).length;
}

/** The viewer's state; strict schema check, so a field the projection should hide can never reach the wire. */
export function stateMessage(state: MatchState, viewer: Viewer): Outgoing {
  const projected = project(state, viewer);
  const checked = ProjectedState.safeParse(projected);
  if (!checked.success) {
    throw new Error(`projected state fails the protocol schema: ${checked.error.message}`);
  }
  return { type: 'state', state: projected };
}

/**
 * The viewer's events of one journaled action, each checked with `ProjectedEvent`, split into several `events`
 * messages with the same seq when there are more than 64 or a frame would pass 16 KB (a late bankruptcy).
 */
export function eventMessages(
  batch: EventBatch,
  state: MatchState,
  viewer: Viewer,
): EventsMessage[] {
  const visible = projectEvents(batch.events, state, viewer);
  const wire: WireEvent[] = [];
  for (const e of visible) {
    const checked = ProjectedEvent.safeParse(e);
    if (!checked.success) throw new Error(`event ${e.type} fails the protocol schema`);
    wire.push(checked.data as WireEvent);
  }
  const out: EventsMessage[] = [];
  let chunk: WireEvent[] = [];
  const flush = (): void => {
    if (chunk.length > 0) out.push({ type: 'events', seq: batch.seq, events: chunk });
    chunk = [];
  };
  for (const e of wire) {
    const next = [...chunk, e];
    if (
      chunk.length > 0 &&
      (next.length > MAX_EVENTS_PER_MESSAGE ||
        frameBytes({ type: 'events', seq: batch.seq, events: next }) > MAX_FRAME_BYTES)
    ) {
      flush();
    }
    chunk.push(e);
  }
  flush();
  return out;
}

/** Scenario audit r1 group 3 M1: raw events a room keeps for the journal of one who (re)joins. */
export const HISTORY_KEPT = 256;
export type HistoryMessage = Extract<ServerMessage, { type: 'history' }>;

/** The newest batches of `batches` holding at most `keep` events (a batch is kept whole or not at all). */
export function keepRecent<B extends { readonly events: readonly unknown[] }>(
  batches: readonly B[],
  keep: number,
): B[] {
  let n = 0;
  let from = batches.length;
  while (from > 0) {
    const size = batches[from - 1]?.events.length ?? 0;
    if (n + size > keep) break;
    n += size;
    from--;
  }
  return batches.slice(from);
}

/**
 * The viewer's last events (oldest first, by action seq) for its match journal after a (re)join: projected like
 * live events, at most `MAX_EVENTS_PER_MESSAGE` and one frame; null when nothing is left to show.
 *
 * Projected against the current state, as live events are against the state after their action: what a viewer may
 * see of an event (an auctioneer's passes, a role offer, a trade's sides) does not change later in a match, since
 * roles are dealt once (start.ts) and a trade's sides are in the event itself.
 */
export function historyMessage(
  recent: readonly EventBatch[],
  state: MatchState,
  viewer: Viewer,
): HistoryMessage | null {
  const wire: { seq: number; events: WireEvent[] }[] = [];
  for (const b of recent) {
    const events: WireEvent[] = [];
    for (const e of projectEvents(b.events, state, viewer)) {
      const checked = ProjectedEvent.safeParse(e);
      if (!checked.success) throw new Error(`event ${e.type} fails the protocol schema`);
      events.push(checked.data as WireEvent);
    }
    if (events.length > 0) wire.push({ seq: b.seq, events });
  }
  let batches = keepRecent(wire, MAX_EVENTS_PER_MESSAGE);
  const msg = (): HistoryMessage => ({ type: 'history', seq: state.seq, batches });
  while (batches.length > 0 && frameBytes(msg()) > MAX_FRAME_BYTES) batches = batches.slice(1);
  return batches.length === 0 ? null : msg();
}

/** A notice and who receives it: every viewer, or only these seats (an offer's two sides). */
export interface Notice {
  readonly seq: number;
  readonly notice: NoticeMessage['notice'];
  readonly to: 'all' | readonly SeatId[];
}
type NoticeMessage = Extract<ServerMessage, { type: 'notice' }>;

/**
 * The §4.12 toast of a system action the room's timer fired, read from the state before it is applied; null
 * for one that is no timeout (the time limit). Only timer-fired actions come here: `advance()` also resolves
 * roles and closes auctions, and those are no timeouts.
 */
export function timeoutNotice(before: MatchState, p: SystemPayload, seq: number): Notice | null {
  const timeout = (
    scope: TimeoutNoticeScope,
    seat: SeatId | null,
    to: Notice['to'] = 'all',
  ): Notice => ({
    seq,
    notice: { kind: 'timeout', scope, seat },
    to,
  });
  const turnSeat = before.turn?.seat ?? null;
  switch (p.type) {
    case 'SYS_ROLE_RESOLVE':
      return timeout('rolePick', null);
    case 'SYS_AUCTION_CLOSE':
      return timeout('auction', null);
    case 'SYS_TRADE_EXPIRE': {
      const o = before.trades[p.offerId];
      return o === undefined ? null : timeout('offer', o.from, [o.from, o.to]);
    }
    case 'SYS_TIMEOUT':
      switch (p.scope) {
        case 'rolePick':
          return timeout('rolePick', null);
        case 'turnStep':
          return timeout(before.turn?.phase === 'preRoll' ? 'roll' : 'end', turnSeat);
        case 'jailDecision':
          return timeout('jail', turnSeat);
        case 'awaitBuy':
          return timeout('buy', turnSeat);
        case 'cardChoice':
          return timeout('card', before.cardChoice?.seat ?? turnSeat);
        case 'debt': {
          const top = before.interrupts[before.interrupts.length - 1];
          return timeout('debt', top?.kind === 'debt' ? top.debtor : turnSeat);
        }
      }
      return null;
    default:
      return null;
  }
}

/** D220, D250: the emergency limit leaves 12 s a turn for everyone, also in the tempos. */
export function emergencyNotices(batches: readonly EventBatch[]): Notice[] {
  return batches
    .filter((b) => b.events.some((e) => e.type === 'EMERGENCY_TIME'))
    .map((b) => ({ seq: b.seq, notice: { kind: 'emergency', sec: DECISION_CAP_SEC }, to: 'all' }));
}

/** The notices a viewer gets: all of them, minus offers between other seats. */
export function noticeMessages(notices: readonly Notice[], viewer: Viewer): NoticeMessage[] {
  const me = viewer.kind === 'seat' ? viewer.seat : null;
  return notices
    .filter((n) => n.to === 'all' || (me !== null && n.to.includes(me)))
    .map((n) => ({ type: 'notice', seq: n.seq, notice: n.notice }));
}
