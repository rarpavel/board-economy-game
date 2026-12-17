/**
 * The match room (spec v9 §12 «Кімната», D86, D87, D122; ADR 0006). Before the start it is a waiting room found by a
 * 6-character code; the host can kick and start; free seats go to bots. After the start the room runs one match;
 * clients receive only their projection of the state (engine-draft §7).
 *
 * The room syncs no Colyseus schema state: the whole match is server-side and each client gets messages built for
 * its viewer, so hidden state never reaches a socket (spec §16, D84).
 */
import { randomUUID } from 'node:crypto';
import { Room, ServerError, type Client, type Deferred, type Delayed } from '@colyseus/core';
import { project } from '@rollisle/engine';
import type { DomainEvent } from '@rollisle/engine';
import {
  ACTION_MESSAGE,
  ActionEnvelope,
  ClientActionId,
  CreateMatchOptions,
  HOST_MESSAGE,
  HostCommand,
  JoinByCodeOptions,
  JoinOptions,
  KICKED_CLOSE_CODE,
  MAX_FRAME_BYTES,
  PROTOCOL_VERSION,
  REPLACED_CLOSE_CODE,
  ROOM_EXPIRED_CLOSE_CODE,
  type RejectionCode,
  type ServerMessage,
} from '@rollisle/protocol';
import { dealStart, matchSetup, type MatchSetup } from './deal.ts';
import { Lobby } from './lobby.ts';
import { Match } from './match.ts';
import { cryptoRng } from './random.ts';
import { TokenBucket } from './rate-limit.ts';
import { RoomTimers } from './timers.ts';
import { RoomCodes } from './room-code.ts';

/** D86: the waiting room lives 30 minutes. */
export const WAITING_ROOM_TTL_MS = 30 * 60 * 1000;
/** Short drops within one process: the seat waits this long before the client counts as gone (ADR 0006 §6). */
export const RECONNECT_WINDOW_SEC = 20;

/** Codes of waiting rooms in this process (one machine at launch, ADR 0006). */
export const roomCodes = new RoomCodes(cryptoRng);

interface Metadata {
  /** Matchmaking filter for `join('match', { code })`; null once the match started. */
  code: string | null;
}

type JoinRequest =
  | { readonly kind: 'create' }
  | { readonly kind: 'code'; readonly code: string }
  | { readonly kind: 'rejoin'; readonly matchId: string; readonly seatToken: string };

function parseJoin(options: unknown): JoinRequest {
  const version = (o: { protocolVersion: number }): void => {
    // ADR 0003 §6: a different version is told apart from a malformed request; the client asks to update.
    if (o.protocolVersion !== PROTOCOL_VERSION) throw new ServerError(426, 'protocol version');
  };
  const create = CreateMatchOptions.safeParse(options);
  if (create.success) {
    version(create.data);
    return { kind: 'create' };
  }
  const code = JoinByCodeOptions.safeParse(options);
  if (code.success) {
    version(code.data);
    return { kind: 'code', code: code.data.code };
  }
  const rejoin = JoinOptions.safeParse(options);
  if (rejoin.success && rejoin.data.seatToken !== undefined) {
    version(rejoin.data);
    return { kind: 'rejoin', matchId: rejoin.data.matchId, seatToken: rejoin.data.seatToken };
  }
  throw new ServerError(400, 'invalid join options');
}

/** Wire messages built from engine values, which are deeply readonly. */
type DeepReadonly<T> = T extends (infer E)[]
  ? readonly DeepReadonly<E>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;
type Outgoing = DeepReadonly<ServerMessage>;

/** JSON size of a decoded message; anything JSON cannot hold (BigInt from msgpack int64) counts as too large. */
function jsonBytes(raw: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(raw) ?? '');
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function send(client: Client, msg: Outgoing): void {
  client.send(msg.type, msg);
}

export class MatchRoom extends Room<{ metadata: Metadata }> {
  /** Seconds a dropped socket may come back (tests shorten it). */
  static reconnectWindowSec = RECONNECT_WINDOW_SEC;
  /** Wall time of match timers, ms (tests move it). */
  static now: () => number = () => Date.now();

  // Members can hold one half-open socket each while they rejoin (ADR 0006 §2); seat limits live in the lobby.
  override maxClients = 10;

  private lobby!: Lobby;
  private setup!: MatchSetup;
  private code: string | null = null;
  private creatorJoined = false;
  private expiry: Delayed | null = null;
  private match: Match | null = null;
  private timers: RoomTimers | null = null;
  private wake: Delayed | null = null;
  /** After a timer action the engine refused (a room bug): no timer fires again before this. */
  private timersRetryAt = 0;
  /** Every session bound to a member, dropped ones in their reconnection window included. */
  private readonly slotBySession = new Map<string, number>();
  /** Reconnection windows of dropped sessions, so a superseded one can be ended at once. */
  private readonly reconnections = new Map<string, Deferred<Client>>();
  /** Per member slot, so a reconnect does not refill it. */
  private readonly buckets = new Map<number, TokenBucket>();

  override onCreate(options: unknown): void {
    const parsed = CreateMatchOptions.safeParse(options);
    if (!parsed.success) throw new ServerError(400, 'invalid create options');
    if (parsed.data.protocolVersion !== PROTOCOL_VERSION) {
      throw new ServerError(426, 'protocol version');
    }
    // roomId = matchId (ADR 0006 §1): clients find the match again with joinById.
    this.roomId = randomUUID();
    this.maxClients = parsed.data.seats * 2;
    this.lobby = new Lobby(parsed.data.seats);
    this.setup = matchSetup(parsed.data.seats, parsed.data);
    this.code = roomCodes.claim();
    void this.setMetadata({ code: this.code });
    this.expiry = this.clock.setTimeout(() => {
      void this.disconnect(ROOM_EXPIRED_CLOSE_CODE);
    }, WAITING_ROOM_TTL_MS);

    this.onMessage(HOST_MESSAGE, (client: Client, raw: unknown) => this.onHost(client, raw));
    this.onMessage(ACTION_MESSAGE, (client: Client, raw: unknown) => this.onAction(client, raw));
  }

  override onJoin(client: Client, options: unknown): void {
    const req = parseJoin(options);
    if (req.kind === 'rejoin') {
      if (req.matchId !== this.roomId) throw new ServerError(400, 'wrong match');
      const slot = this.lobby.slotOfToken(req.seatToken);
      if (slot === null) throw new ServerError(403, 'unknown seat token');
      this.bind(client, slot);
      this.sync(client);
      if (!this.lobby.started) this.broadcastLobby();
      return;
    }
    if (req.kind === 'create') {
      // Only the creator joins with create options; anyone else needs the code.
      if (this.creatorJoined) throw new ServerError(400, 'invalid join options');
      this.creatorJoined = true;
    } else if (this.lobby.started || req.code !== this.code) {
      throw new ServerError(404, 'no room with this code');
    }
    const seat = this.lobby.join();
    if (seat === null) throw new ServerError(403, 'room is full');
    this.slotBySession.set(client.sessionId, seat.slot);
    send(client, {
      type: 'joined',
      matchId: this.roomId,
      slot: seat.slot,
      seatToken: seat.seatToken,
    });
    this.broadcastLobby();
  }

  override async onDrop(client: Client): Promise<void> {
    const slot = this.slotBySession.get(client.sessionId);
    if (slot === undefined) return;
    this.setConnected(slot, false);
    const window = this.allowReconnection(client, MatchRoom.reconnectWindowSec);
    this.reconnections.set(client.sessionId, window);
    try {
      await window;
    } catch {
      // Window passed or superseded: onLeave follows.
    } finally {
      this.reconnections.delete(client.sessionId);
    }
  }

  override onReconnect(client: Client): void {
    const slot = this.slotBySession.get(client.sessionId);
    // Superseded or kicked while it was away.
    if (slot === undefined || this.lobby.member(slot) === undefined) {
      this.slotBySession.delete(client.sessionId);
      client.leave(REPLACED_CLOSE_CODE);
      return;
    }
    this.setConnected(slot, true);
    this.sync(client);
  }

  override onLeave(client: Client): void {
    const slot = this.slotBySession.get(client.sessionId);
    this.slotBySession.delete(client.sessionId);
    // A replaced or kicked socket was unbound before it closed.
    if (slot === undefined) return;
    this.lobby.leave(slot);
    if (!this.lobby.started) this.broadcastLobby();
  }

  override onDispose(): void {
    if (this.code !== null) roomCodes.release(this.code);
    this.code = null;
  }

  private onHost(client: Client, raw: unknown): void {
    const slot = this.slotBySession.get(client.sessionId);
    const parsed = HostCommand.safeParse(raw);
    if (slot === undefined || !parsed.success) {
      send(client, { type: 'rejected', clientActionId: null, code: 'INVALID_MESSAGE' });
      return;
    }
    if (parsed.data.type === 'kick') {
      const target = parsed.data.slot;
      const refusal = this.lobby.kick(slot, target);
      if (refusal !== null) {
        const code = refusal === 'NO_SUCH_MEMBER' ? 'INVALID_MESSAGE' : refusal;
        send(client, { type: 'rejected', clientActionId: null, code });
        return;
      }
      this.unbindSlot(target, null, KICKED_CLOSE_CODE);
      this.broadcastLobby();
      return;
    }
    this.start(client, slot);
  }

  /**
   * ADR 0003 §3, spec §16 D83: token bucket → frame size → Zod → seat → engine (with the room's randomness) →
   * journal. Never throws out: any error is a rejection and the action is not applied.
   */
  private onAction(client: Client, raw: unknown): void {
    const id = ClientActionId.safeParse(
      (raw as { clientActionId?: unknown } | null)?.clientActionId,
    );
    const clientActionId = id.success ? id.data : null;
    const reject = (code: RejectionCode): void =>
      send(client, { type: 'rejected', clientActionId, code });
    try {
      const slot = this.slotBySession.get(client.sessionId);
      if (this.match === null || slot === undefined) return reject('WRONG_PHASE');
      // D85: an action counts only if it came before the deadline; a passed deadline is applied first.
      this.fireDue();
      let bucket = this.buckets.get(slot);
      if (bucket === undefined) {
        bucket = new TokenBucket(MatchRoom.now());
        this.buckets.set(slot, bucket);
      }
      if (!bucket.take(MatchRoom.now())) return reject('RATE_LIMITED');
      if (jsonBytes(raw) > MAX_FRAME_BYTES) return reject('FRAME_TOO_LARGE');
      const parsed = ActionEnvelope.safeParse(raw);
      if (!parsed.success) return reject('INVALID_MESSAGE');
      const env = parsed.data;
      if (this.lobby.seatOf(slot) !== env.seatId) return reject('NOT_YOUR_SEAT');
      const seqBefore = this.match.state.seq;
      const outcome = this.match.submit(env.seatId, env.clientActionId, env.action);
      if (!outcome.ok) return reject(outcome.code);
      // A repeated id answers again without a new state.
      if (outcome.seq > seqBefore) this.afterChange([...outcome.events, ...this.roomSteps()]);
      send(client, { type: 'accepted', clientActionId: env.clientActionId, seq: outcome.seq });
    } catch (e) {
      console.error('action handler failed', e);
      reject('INTERNAL_ERROR');
    }
  }

  /** Room steps after an action; a failure is a room bug, logged, and the action itself stays journaled. */
  private roomSteps(): DomainEvent[] {
    try {
      return (this.match?.advance() ?? []).flatMap((r) => (r.ok ? r.events : []));
    } catch (e) {
      console.error('room step failed', e);
      return [];
    }
  }

  /**
   * Applies every system action whose deadline has passed (engine-draft §5), then schedules the next wake-up. A
   * wake may come early (the Colyseus clock ticks every 50 ms) or find nothing due: it always reschedules.
   */
  private fireDue(): void {
    const match = this.match;
    const timers = this.timers;
    if (match === null || timers === null) return;
    const events: DomainEvent[] = [];
    let applied = false;
    for (let guard = 0; guard < 100; guard++) {
      const now = MatchRoom.now();
      timers.sync(match.state, now, events.splice(0));
      if (now < this.timersRetryAt) break;
      const p = timers.due(match.state, now, cryptoRng);
      if (p === null) break;
      const r = match.applySystem(p);
      if (!r.ok) {
        console.error(`timer action ${p.type} rejected: ${r.code}`);
        this.timersRetryAt = now + 1000;
        break;
      }
      events.push(...r.events, ...this.roomSteps());
      applied = true;
    }
    if (applied) this.afterChange(events);
    else this.scheduleWake();
  }

  /** After the match changed: timers, the next wake-up, and every client's new state. */
  private afterChange(events: readonly DomainEvent[]): void {
    const match = this.match;
    const timers = this.timers;
    if (match === null || timers === null) return;
    timers.sync(match.state, MatchRoom.now(), events);
    this.scheduleWake();
    this.pushState();
  }

  private scheduleWake(): void {
    const match = this.match;
    const timers = this.timers;
    this.wake?.clear();
    this.wake = null;
    if (match === null || timers === null || match.state.status === 'finished') return;
    const now = MatchRoom.now();
    const at = Math.max(
      timers.nextWake(match.state, now) ?? Number.POSITIVE_INFINITY,
      this.timersRetryAt,
    );
    if (Number.isFinite(at)) {
      this.wake = this.clock.setTimeout(() => this.fireDue(), Math.max(0, at - now));
    }
  }

  /** Every client gets the new state projected for its own viewer (engine-draft §7) and the running timers. */
  private pushState(): void {
    const match = this.match;
    if (match === null) return;
    for (const c of this.clients) {
      const slot = this.slotBySession.get(c.sessionId);
      if (slot === undefined) continue;
      const seat = this.lobby.seatOf(slot);
      const viewer =
        seat === null ? { kind: 'spectator' as const } : { kind: 'seat' as const, seat };
      send(c, { type: 'state', state: project(match.state, viewer) });
      this.sendTimers(c);
    }
  }

  private sendTimers(client: Client): void {
    const match = this.match;
    const timers = this.timers;
    if (match === null || timers === null) return;
    const now = MatchRoom.now();
    send(client, {
      type: 'timers',
      seq: match.state.seq,
      clockMs: Math.floor(timers.clockMs),
      limitMs: match.state.settings.matchLimitMin * 60_000,
      deadlines: timers.deadlines().map((d) => ({
        scope: d.scope,
        seat: d.seat,
        msLeft: Math.max(0, Math.floor(d.at - now)),
      })),
    });
  }

  private start(client: Client, by: number): void {
    const table = this.lobby.start(by, cryptoRng);
    if (typeof table === 'string') {
      send(client, { type: 'rejected', clientActionId: null, code: table });
      return;
    }
    // The code is free again and nobody can find the room by it; rejoin stays by matchId.
    if (this.code !== null) roomCodes.release(this.code);
    this.code = null;
    void this.setMetadata({ code: null });
    this.expiry?.clear();
    this.expiry = null;
    // The match outlives its sockets (ADR 0006 §5).
    this.autoDispose = false;
    this.match = Match.start(dealStart(this.setup, table.seatOrder, cryptoRng), cryptoRng);
    this.timers = new RoomTimers(this.setup.settings, MatchRoom.now());
    this.timers.sync(this.match.state, MatchRoom.now());
    for (const c of this.clients) this.sync(c);
    this.afterChange([]);
  }

  /** Newest connection of a seat wins: older sockets of the same slot are closed (ADR 0006 §2). */
  private bind(client: Client, slot: number): void {
    this.unbindSlot(slot, client.sessionId, REPLACED_CLOSE_CODE);
    this.slotBySession.set(client.sessionId, slot);
    this.setConnected(slot, true);
  }

  /**
   * Unbinds every session of a slot but `keep`: open sockets are closed with `closeCode`, dropped ones lose their
   * reconnection window (its seat reservation is freed, and the later onLeave finds no slot).
   */
  private unbindSlot(slot: number, keep: string | null, closeCode: number): void {
    for (const [sessionId, s] of [...this.slotBySession]) {
      if (s !== slot || sessionId === keep) continue;
      this.slotBySession.delete(sessionId);
      this.clients.getById(sessionId)?.leave(closeCode);
      this.reconnections.get(sessionId)?.reject(new Error('superseded'));
    }
  }

  private setConnected(slot: number, connected: boolean): void {
    const m = this.lobby.member(slot);
    if (m === undefined || m.connected === connected) return;
    m.connected = connected;
    if (!this.lobby.started) this.broadcastLobby();
  }

  /** Full picture for one client: the waiting room, or the welcome and its projected state. */
  private sync(client: Client): void {
    const slot = this.slotBySession.get(client.sessionId);
    if (slot === undefined) return;
    if (this.match === null) {
      this.sendLobby(client, slot);
      return;
    }
    const seat = this.lobby.seatOf(slot);
    send(client, {
      type: 'welcome',
      protocolVersion: PROTOCOL_VERSION,
      matchId: this.roomId,
      seat,
      config: this.setup.config,
    });
    const viewer = seat === null ? { kind: 'spectator' as const } : { kind: 'seat' as const, seat };
    send(client, { type: 'state', state: project(this.match.state, viewer) });
    this.sendTimers(client);
  }

  private broadcastLobby(): void {
    for (const c of this.clients) {
      const slot = this.slotBySession.get(c.sessionId);
      if (slot !== undefined) this.sendLobby(c, slot);
    }
  }

  private sendLobby(client: Client, slot: number): void {
    const host = this.lobby.host;
    if (host === null || this.code === null) return;
    send(client, {
      type: 'lobby',
      code: this.code,
      seats: this.lobby.seats,
      host,
      you: slot,
      members: this.lobby.list().map((m) => ({ slot: m.slot, connected: m.connected })),
    });
  }
}
