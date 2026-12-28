/**
 * One load client (spec #76 decision 1): an SDK socket that plays its seat from the projected state it receives,
 * like a person would: it waits a random 2–8 s (crypto.randomInt) and then answers with the medium bot's choice. The
 * bot reads the projection only (the same view a browser has). Talks to the public room protocol only.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { Client, type Room } from '@colyseus/sdk';
import { createMediumBot, legalOptions, pendingDecisions, isLegal, type Bot } from '@rollisle/bots';
import type { CardId, MatchState, ProjectedState, RulesetConfig, SeatId } from '@rollisle/engine';
import {
  type ClientIntent,
  PROTOCOL_VERSION,
  ServerMessage,
  type SpectateOptions,
} from '@rollisle/protocol';

// `hint` (#96) is itself a union by concept; every other option is one object.
const MESSAGE_TYPES = [
  ...new Set(
    ServerMessage.options.flatMap((o) =>
      'shape' in o ? [o.shape.type.value] : o.options.map((x) => x.shape.type.value),
    ),
  ),
];
/** The room's bots fall back to the safe option after this many answers to one decision (room-bots.ts). */
const MAX_REPEAT = 40;

/**
 * One drop of a socket and what came of it (#127: who did not come back after the restart, and why).
 * `lobby`: the socket was in a room whose match had not started, so there is no match to come back to.
 * `closed`: the run closed the client while it was still trying (its match ended, or its start was given up).
 */
export interface DropRecord {
  /** performance.now() of the drop. */
  readonly at: number;
  readonly matchId: string | null;
  readonly role: 'seat' | 'spectator' | 'lobby';
  outcome: 'open' | 'back' | 'lost' | 'closed';
  /** Drop → the seat's state again, ms. */
  backMs: number | null;
  tries: number;
  /** The last failed join's message. */
  lastError: string | null;
}

export interface PlayerStats {
  /** Send → accepted, ms. */
  readonly latencyMs: number[];
  readonly rejects: Map<string, number>;
  dropped: number;
  /** Drop → the seat's state again, ms: clients that came back after a drop (`rejoin`). */
  readonly rejoinMs: number[];
  /** Seats that did not come back within REJOIN_GIVE_UP_MS. */
  lostSeats: number;
  /** Drops of sockets in a room whose match had not started (they are in `dropped` too). */
  lobbyDrops: number;
  /** Every counted drop with its outcome. */
  readonly drops: DropRecord[];
  policyErrors: number;
  /** The first policy error, for the report. */
  firstPolicyError: string | null;
}

export function newStats(): PlayerStats {
  return {
    latencyMs: [],
    rejects: new Map(),
    dropped: 0,
    rejoinMs: [],
    lostSeats: 0,
    lobbyDrops: 0,
    drops: [],
    policyErrors: 0,
    firstPolicyError: null,
  };
}

export interface PlayerOptions {
  readonly endpoint: string;
  /** Guest session token (Better Auth); null = a server without auth (unit tests). */
  readonly token: string | null;
  readonly thinkMs: readonly [number, number];
  readonly stats: PlayerStats;
  /**
   * After a drop the client comes back to its seat like a browser does (ADR 0006: join by match id with the seat
   * token), retrying until REJOIN_GIVE_UP_MS. Off = a drop is only counted (the capacity steps).
   */
  readonly rejoin?: boolean;
}

/** A browser retries with backoff; the room keeps the seat's place in the match for the whole match. */
const REJOIN_RETRY_MS = [250, 500, 1000, 2000, 3000] as const;
const REJOIN_GIVE_UP_MS = 120_000;

const rng = { int: (n: number): number => randomInt(n) };

/**
 * The projection with its hidden parts filled in so the bots' legality probe can run the engine on it, the way a
 * browser guesses: the draw pile becomes the whole deck (which card comes is unknown, only that one comes), the
 * room-only mini-deck stays empty, an auction hides who passed, the next offer id follows the known trades. The probe
 * only filters candidates; the room decides on the real state.
 */
export function probeState(p: ProjectedState, config: RulesetConfig): MatchState {
  const offers = Object.keys(p.trades).map(Number);
  return {
    ...p,
    config,
    deck: { drawPile: config.deck.map((c) => c.id as CardId), discard: [] },
    globalMiniDeck: { drawPile: [], discard: [] },
    interrupts: p.interrupts.map((x) =>
      x.kind === 'auction' ? { ...x, passed: x.passed ?? [] } : x,
    ),
    lastOfferId: Math.max(0, ...offers),
  } as MatchState;
}

export class LoadPlayer {
  private room: Room | null = null;
  private seat: SeatId | null = null;
  private config: RulesetConfig | null = null;
  private state: MatchState | null = null;
  private timer: NodeJS.Timeout | null = null;
  private inFlight: { id: string; at: number; type: ClientIntent['type'] } | null = null;
  /** The auction cell this seat passed on: the projection hides who passed, the seat itself knows. */
  private passedAuction: number | null = null;
  private lastKey = '';
  private repeats = 0;
  private closing = false;
  private seatToken: string | null = null;
  private spectator = false;
  /** When the socket dropped, until the seat's state arrives again. */
  private droppedAt: number | null = null;
  private rejoining = false;
  /** The drop being recovered from, for its record. */
  private drop: DropRecord | null = null;
  /**
   * Spec 76 decision 1 asks for clients that buy with a reserve, build, bid and offer trades now and then: the
   * medium bot does all of it (the easy bot never builds or trades), so writes and trade traffic are in the load.
   */
  private readonly bot: Bot = createMediumBot();
  /** The room code once the lobby is known. */
  code: string | null = null;
  matchId: string | null = null;
  finished = false;
  /** When the room last sent its state (performance.now()): a match whose clients hear nothing has stalled. */
  lastStateAt: number | null = null;

  private readonly opts: PlayerOptions;

  constructor(opts: PlayerOptions) {
    this.opts = opts;
  }

  private client(): Client {
    const c = new Client(this.opts.endpoint);
    if (this.opts.token !== null) c.auth.token = this.opts.token;
    return c;
  }

  /** `limitMin`: the match's time limit (spec D22); left out = the room's default. */
  async create(seats: number, limitMin?: number): Promise<void> {
    this.attach(
      await this.client().create('match', {
        protocolVersion: PROTOCOL_VERSION,
        seats,
        ...(limitMin === undefined ? {} : { limitMin }),
      }),
    );
  }

  /** Watches a started match (spec #76: 1 spectator per 10 matches). */
  async spectate(matchId: string): Promise<void> {
    // No session: a signed-in socket is bound to its seat (or refused), a spectator comes in without one.
    this.spectator = true;
    this.matchId = matchId;
    this.attach(
      await new Client(this.opts.endpoint).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        spectate: true,
      } satisfies SpectateOptions),
    );
  }

  async join(code: string): Promise<void> {
    this.attach(await this.client().join('match', { protocolVersion: PROTOCOL_VERSION, code }));
  }

  start(): void {
    this.room?.send('host', { type: 'start' });
  }

  get started(): boolean {
    return this.seat !== null;
  }

  async leave(): Promise<void> {
    this.closing = true;
    if (this.drop?.outcome === 'open') this.drop.outcome = 'closed';
    if (this.timer !== null) clearTimeout(this.timer);
    await this.room?.leave().catch(() => undefined);
  }

  private attach(room: Room): void {
    this.room = room;
    room.reconnection.enabled = false;
    room.onLeave(() => {
      // A socket replaced by a rejoin is not the seat's socket any more.
      if (this.closing || this.finished || room !== this.room) return;
      // A socket that drops again before its state came back is still the one drop the client recovers from.
      if (this.droppedAt === null) {
        const s = this.opts.stats;
        s.dropped += 1;
        const role = this.matchId === null ? 'lobby' : this.spectator ? 'spectator' : 'seat';
        if (role === 'lobby') s.lobbyDrops += 1;
        this.drop = {
          at: performance.now(),
          matchId: this.matchId,
          role,
          outcome: 'open',
          backMs: null,
          tries: 0,
          lastError: null,
        };
        s.drops.push(this.drop);
      }
      if (this.opts.rejoin === true && this.matchId !== null) void this.comeBack();
    });
    for (const t of MESSAGE_TYPES) {
      room.onMessage(t, (raw: unknown) => {
        const m = ServerMessage.safeParse(raw);
        if (m.success) this.onMessage(m.data);
      });
    }
  }

  /** The seat (or the spectator's place) again after a drop: the same join a browser makes on reconnect (client net/connection.ts `rejoin`). */
  private async comeBack(): Promise<void> {
    const matchId = this.matchId;
    if (matchId === null || this.rejoining) return;
    this.rejoining = true;
    const since = performance.now();
    // A second drop before the state came back still counts from the first one.
    this.droppedAt ??= since;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.inFlight = null;
    for (let i = 0; performance.now() - since < REJOIN_GIVE_UP_MS; i++) {
      await new Promise((r) =>
        setTimeout(r, REJOIN_RETRY_MS[Math.min(i, REJOIN_RETRY_MS.length - 1)]),
      );
      if (this.closing) return;
      if (this.drop !== null) this.drop.tries += 1;
      try {
        const room = this.spectator
          ? await new Client(this.opts.endpoint).joinById(matchId, {
              protocolVersion: PROTOCOL_VERSION,
              matchId,
              spectate: true,
            } satisfies SpectateOptions)
          : await this.client().joinById(matchId, {
              protocolVersion: PROTOCOL_VERSION,
              matchId,
              ...(this.seatToken === null ? {} : { seatToken: this.seatToken }),
            });
        this.rejoining = false;
        if (this.closing) void room.leave().catch(() => undefined);
        else this.attach(room);
        return;
      } catch (e) {
        // the server is not back yet, or the match is still being restored
        if (this.drop !== null) this.drop.lastError = (e as Error).message.slice(0, 200);
      }
    }
    this.opts.stats.lostSeats += 1;
    if (this.drop !== null) this.drop.outcome = 'lost';
    this.drop = null;
    this.rejoining = false;
    this.droppedAt = null;
  }

  private onMessage(m: ServerMessage): void {
    switch (m.type) {
      case 'joined':
        this.seatToken = m.seatToken;
        return;
      case 'lobby':
        this.code = m.code;
        return;
      case 'welcome':
        this.matchId = m.matchId;
        this.seat = m.seat;
        this.config = m.config;
        return;
      case 'state':
        this.lastStateAt = performance.now();
        if (this.config === null) return;
        if (this.droppedAt !== null) {
          const ms = performance.now() - this.droppedAt;
          this.opts.stats.rejoinMs.push(ms);
          this.droppedAt = null;
          if (this.drop !== null) {
            this.drop.outcome = 'back';
            this.drop.backMs = ms;
          }
          this.drop = null;
        }
        this.state = probeState(m.state as ProjectedState, this.config);
        if (this.auctionCell() !== this.passedAuction) this.passedAuction = null;
        else if (this.seat !== null) this.state = withPass(this.state, this.seat);
        if (m.state.status === 'finished') this.finished = true;
        this.schedule();
        return;
      case 'accepted':
        if (this.inFlight?.id === m.clientActionId) {
          this.opts.stats.latencyMs.push(performance.now() - this.inFlight.at);
          if (this.inFlight.type === 'AUCTION_PASS') this.passedAuction = this.auctionCell();
          this.inFlight = null;
          this.schedule();
        }
        return;
      case 'rejected': {
        const s = this.opts.stats.rejects;
        s.set(m.code, (s.get(m.code) ?? 0) + 1);
        if (this.inFlight !== null && this.inFlight.id === m.clientActionId) this.inFlight = null;
        this.schedule();
        return;
      }
      default:
        return;
    }
  }

  private auctionCell(): number | null {
    const a = this.state?.interrupts.find((x) => x.kind === 'auction');
    return a === undefined ? null : a.cell;
  }

  /** A decision of this seat is waited for and nothing is in flight: think, then act. */
  private schedule(): void {
    if (this.closing || this.timer !== null || this.inFlight !== null || this.mine() === null)
      return;
    const [lo, hi] = this.opts.thinkMs;
    this.timer = setTimeout(
      () => {
        this.timer = null;
        this.act();
      },
      hi > lo ? lo + randomInt(hi - lo) : lo,
    );
  }

  private mine(): ReturnType<typeof pendingDecisions>[number] | null {
    const s = this.state;
    if (s === null || this.seat === null || s.status === 'finished') return null;
    try {
      return pendingDecisions(s).find((p) => p.seat === this.seat) ?? null;
    } catch {
      return null;
    }
  }

  private act(): void {
    const s = this.state;
    const p = this.mine();
    if (s === null || p === null || this.seat === null || this.config === null) return;
    let intent: ClientIntent | undefined;
    try {
      const legal = legalOptions(s, p.seat, p.decision);
      intent = legal[0];
      const key = `${s.turn?.turnId ?? -1}:${JSON.stringify(p.decision)}`;
      this.repeats = key === this.lastKey ? this.repeats + 1 : 0;
      this.lastKey = key;
      if (legal.length > 0 && this.repeats < MAX_REPEAT) {
        intent = this.bot.decide({
          view: s as never,
          config: this.config,
          seat: p.seat,
          decision: p.decision,
          legal,
          isLegal: (x) => isLegal(s, p.seat, x),
          table: { humans: [], newcomers: [] },
          rng,
        });
      }
    } catch (e) {
      this.opts.stats.policyErrors += 1;
      this.opts.stats.firstPolicyError ??= `${JSON.stringify(p.decision)}: ${(e as Error).stack ?? String(e)}`;
    }
    if (intent === undefined) return;
    const id = randomUUID();
    this.inFlight = { id, at: performance.now(), type: intent.type };
    this.room?.send('action', { clientActionId: id, seatId: this.seat, action: intent });
  }
}

/** The open auction with this seat among those who passed (it knows its own pass). */
function withPass(s: MatchState, seat: SeatId): MatchState {
  return {
    ...s,
    interrupts: s.interrupts.map((x) =>
      x.kind === 'auction' && !x.passed.includes(seat) ? { ...x, passed: [...x.passed, seat] } : x,
    ),
  };
}

/** A guest session from Better Auth (#69); null when the server has no auth routes. */
export async function guestToken(endpoint: string, origin = endpoint): Promise<string | null> {
  // Node's fetch marks itself as a CORS request, so Better Auth wants an Origin it trusts: the server's own
  // locally, WEB_ORIGIN against staging (LOAD_ORIGIN).
  const res = await fetch(`${endpoint}/api/auth/sign-in/anonymous`, {
    method: 'POST',
    headers: { origin },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`guest sign-in: HTTP ${res.status}`);
  return ((await res.json()) as { token: string }).token;
}
