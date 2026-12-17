/**
 * What one viewer receives (engine-draft v9 §7; spec v9 §16 D83, D84; ADR 0003 §5). The room keeps the whole match
 * server-side and syncs no Colyseus schema state: the public part a client sees is exactly `project(state, viewer)`
 * and `projectEvents(...)`, built here per viewer and checked against the protocol schemas before it is sent. Deck
 * order, spare randomness, auction passes, others' trade offers and role picks stay in the server-only part (the
 * engine state and the journal).
 */
import { project, projectEvents } from '@rollisle/engine';
import type { DomainEvent, MatchState, Viewer } from '@rollisle/engine';
import {
  MAX_EVENTS_PER_MESSAGE,
  MAX_FRAME_BYTES,
  ProjectedEvent,
  ProjectedState,
  type ServerMessage,
  type WireEvent,
} from '@rollisle/protocol';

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

export function frameBytes(msg: unknown): number {
  return Buffer.byteLength(JSON.stringify(msg));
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
