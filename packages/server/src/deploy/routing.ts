/**
 * Routing while two machines run during a deploy (spec #72 decision 3, D81, D91, ADR 0006 «Routing on Fly.io», ADR 0009):
 * before Colyseus handles a matchmaking request or a WebSocket upgrade that names a match, the machine checks who owns
 * it in `matches` and, when it is another live machine, sends the request there. A draining machine sends new matches
 * elsewhere. How a request gets to the other machine is the relay: on Fly a `fly-replay` header (the Fly proxy replays
 * it); on the VPS (two server containers behind Caddy) the matchmaking call is forwarded to the other container and
 * the upgrade is answered with `x-rollisle-route`, which Caddy replays. Without an instance id (local play, tests)
 * every request is served here.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { matchMaker, ServerError, type Server } from '@colyseus/core';
import { JoinByCodeOptions } from '@rollisle/protocol';
import type { MatchStatus } from '../db/schema.ts';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS } from '../rematch.ts';
import { httpServerOf, interceptHttp, pathOf } from './http-server.ts';

/** Who owns a match or a waiting room code, from `matches`. */
export interface RouteRow {
  readonly ownerMachine: string;
  /** Epoch ms. */
  readonly leaseUntil: number;
  readonly status: MatchStatus;
}

export type RouteRequest =
  | { readonly kind: 'create' }
  | { readonly kind: 'code'; readonly code: string }
  /** joinById, or the WebSocket upgrade of a seat reservation. */
  | { readonly kind: 'match'; readonly matchId: string };

export type RouteDecision =
  | { readonly kind: 'serve' }
  | { readonly kind: 'claim' }
  | {
      readonly kind: 'replay';
      readonly target: 'elsewhere' | { readonly instance: string };
    };

export interface RouteContext {
  /** FLY_MACHINE_ID or INSTANCE_ID; null = a single process, nothing to route. */
  readonly self: string | null;
  readonly draining: boolean;
  /** This process holds the room (by id or by code). */
  readonly local: boolean;
  readonly row: RouteRow | null;
  readonly now: number;
}

/**
 * Network audit r5 M1: how long after the owner's last lease a finished match is still sent there: the results window
 * and the rematch window (rematch.ts) and the time to make the rematch room, with a margin for the lease itself.
 */
export const FINISHED_ROUTE_MS = RESULTS_WINDOW_MS + REMATCH_WINDOW_MS + 30_000;

const SERVE: RouteDecision = { kind: 'serve' };
const ELSEWHERE: RouteDecision = { kind: 'replay', target: 'elsewhere' };

export function decideRoute(req: RouteRequest, ctx: RouteContext): RouteDecision {
  if (ctx.self === null || ctx.local) return SERVE;
  if (req.kind === 'create') return ctx.draining ? ELSEWHERE : SERVE;
  const row = ctx.row;
  if (row === null || row.ownerMachine === ctx.self) return SERVE;
  const leaseLive = row.leaseUntil > ctx.now;
  if (leaseLive) return { kind: 'replay', target: { instance: row.ownerMachine } };
  // Network audit r5 M1: a finished match keeps its results room (rematch vote) on its owner, whose lease is not
  // renewed after the end; the owner is trusted for as long as that room can be open (spec §25 З347).
  if (row.status === 'finished' && ctx.now < row.leaseUntil + FINISHED_ROUTE_MS)
    return { kind: 'replay', target: { instance: row.ownerMachine } };
  // The owner is gone. A waiting room dies with its machine (the room answers 404); a live match is claimed (#64).
  if (req.kind === 'code' || row.status === 'waiting') return SERVE;
  if (row.status !== 'playing' && row.status !== 'paused') return SERVE;
  return ctx.draining ? ELSEWHERE : { kind: 'claim' };
}

/**
 * Backlog C15, D08 (spec §25 З459): a match whose room this machine does not have (Colyseus 522) and that will not come
 * back: abandoned after its start, or finished with its results room gone (it lived on this machine, which keeps it only while it runs,
 * or the owner's trust window has passed). A finished match whose results room may still be open on a live owner is
 * not (its rejoin is routed there).
 */
export function endedForGood(
  row: (RouteRow & { readonly started: boolean }) | null,
  self: string,
  now: number,
): boolean {
  if (row === null) return false;
  // A waiting room closed without a start keeps its own notice («Кімната закрилася», З210).
  if (row.status === 'abandoned') return row.started;
  if (row.status !== 'finished') return false;
  return row.ownerMachine === self || now >= row.leaseUntil + FINISHED_ROUTE_MS;
}

/**
 * Lobby crash (spec §25 З512): a waiting room whose room this machine does not have (Colyseus 522) and that is not
 * coming back. Waiting rooms are never restored (#62 decision 4): one of this machine is gone with its old process (the
 * new one renews the row's lease, so the lease says nothing), one of another machine whose lease ran out is gone with
 * it. A live owner elsewhere is routed to before this is asked.
 */
export function lobbyLost(row: RouteRow | null, self: string, now: number): boolean {
  if (row === null || row.status !== 'waiting') return false;
  return row.ownerMachine === self || now >= row.leaseUntil;
}

export function flyReplayHeader(target: 'elsewhere' | { readonly instance: string }): string {
  return target === 'elsewhere' ? 'elsewhere=true' : `instance=${target.instance}`;
}

export type ClaimOutcome = 'restored' | 'taken' | 'gone';

/** Header of an upgrade answer that names the container Caddy replays it to (deploy/playtest/Caddyfile). */
export const ROUTE_HEADER = 'x-rollisle-route';
/** Marks a matchmaking call forwarded by a peer: it is served where it lands, never routed again. */
export const FORWARDED_HEADER = 'x-rollisle-forwarded';

/** A matchmaking call as Colyseus got it, to make again on another instance. */
export interface ForwardCall {
  readonly method: string;
  readonly roomName: string;
  readonly options: unknown;
  readonly headers: Headers | undefined;
}

/** How a request for another instance gets there. */
export type Relay =
  | { readonly kind: 'fly' }
  | {
      readonly kind: 'proxy';
      /** INSTANCE_PEERS: the only instances requests go to; `elsewhere` = the first one that is not this one. */
      readonly peers: readonly string[];
      /** Makes the call on that instance and returns its answer, or throws its error (deploy/forward.ts). */
      readonly forward: (instance: string, call: ForwardCall) => Promise<unknown>;
    };

const FLY: Relay = { kind: 'fly' };

/** The instance a proxy relay sends to; null = none it may reach (the request is served here). */
export function proxyTarget(
  target: 'elsewhere' | { readonly instance: string },
  self: string,
  peers: readonly string[],
): string | null {
  if (target === 'elsewhere') return peers.find((p) => p !== self) ?? null;
  return target.instance !== self && peers.includes(target.instance) ? target.instance : null;
}

export interface RoutingDeps {
  readonly self: string | null;
  readonly draining: () => boolean;
  readonly isLocalRoom: (matchId: string) => boolean;
  readonly hasLocalCode: (code: string) => boolean;
  readonly byId: (matchId: string) => Promise<RouteRow | null>;
  readonly byCode: (code: string) => Promise<RouteRow | null>;
  /**
   * Claims and restores a match whose owner is gone (#64 claim path). `restored` = the room is local now; `taken` =
   * another machine claimed it first (look again); `gone` = abandoned or failed (the room answers 404).
   */
  readonly claim: (matchId: string) => Promise<ClaimOutcome>;
  readonly now: () => number;
  /** Default: Fly (`fly-replay`). */
  readonly relay?: Relay;
}

/** Status of the matchmaking answer that carries `fly-replay`; the proxy replays it, the client never sees it. */
const REPLAY_STATUS = 409;
/** Colyseus WebSocket path: `/<processId>/<roomId>`. */
const UPGRADE_PATH = /^\/[a-zA-Z0-9_-]+\/([a-zA-Z0-9_-]+)$/;
/** Match ids are UUIDs (ADR 0006 §1); anything else is not looked up (the room answers 404). */
export const MATCH_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function decide(deps: RoutingDeps, req: RouteRequest): Promise<RouteDecision> {
  if (deps.self === null) return SERVE;
  if (req.kind === 'match' && !MATCH_ID.test(req.matchId)) return SERVE;
  const local =
    req.kind === 'match'
      ? deps.isLocalRoom(req.matchId)
      : req.kind === 'code'
        ? deps.hasLocalCode(req.code)
        : false;
  let row: RouteRow | null = null;
  if (!local && req.kind !== 'create') {
    try {
      row = req.kind === 'match' ? await deps.byId(req.matchId) : await deps.byCode(req.code);
    } catch (e) {
      // Without the routing table the machine serves what it can (D91: the room itself refuses new matches).
      console.error('routing lookup failed', (e as Error).message);
    }
  }
  return decideRoute(req, {
    self: deps.self,
    draining: deps.draining(),
    local,
    row,
    now: deps.now(),
  });
}

/** Decides; a claim is carried out here, and a claim lost to another machine is routed to the winner. */
async function resolve(deps: RoutingDeps, req: RouteRequest): Promise<RouteDecision> {
  const d = await decide(deps, req);
  if (d.kind !== 'claim' || req.kind !== 'match') return d;
  const outcome = await deps.claim(req.matchId);
  if (outcome !== 'taken') return SERVE;
  const again = await decide(deps, req);
  return again.kind === 'claim' ? SERVE : again;
}

function requestOf(method: string, roomName: string, options: unknown): RouteRequest | null {
  if (method === 'create' || method === 'joinOrCreate') return { kind: 'create' };
  if (method === 'joinById' || method === 'reconnect') return { kind: 'match', matchId: roomName };
  if (method === 'join') {
    const byCode = JoinByCodeOptions.safeParse(options);
    if (byCode.success) return { kind: 'code', code: byCode.data.code };
  }
  return null;
}

function routeHeaderLine(instance: string | null): string | null {
  return instance === null ? null : `${ROUTE_HEADER}: ${instance}`;
}

let uninstall: (() => void) | null = null;

/**
 * Installs the routing on the server's HTTP layer: matchmaking through `matchMaker.controller.invokeMethod` (the
 * response object is reached through AsyncLocalStorage to add the header), upgrades before the WebSocket handshake.
 * Install it after `guardMatchmaking`, so a replayed request is not counted by the limits of this machine.
 */
export function installRouting(server: Server, deps: RoutingDeps): () => void {
  uninstall?.();
  const responses = new AsyncLocalStorage<ServerResponse>();
  interceptHttp(httpServerOf(server), (event, args, next) => {
    if (event === 'request') {
      responses.run(args[1] as ServerResponse, next);
      return;
    }
    const req = args[0] as IncomingMessage;
    const socket = args[1] as Duplex;
    const m = UPGRADE_PATH.exec(pathOf(req));
    const self = deps.self;
    if (self === null || m?.[1] === undefined) {
      next();
      return;
    }
    const matchId = m[1];
    resolve(deps, { kind: 'match', matchId }).then(
      (d) => {
        if (socket.destroyed) return;
        if (d.kind === 'replay') {
          const relay = deps.relay ?? FLY;
          const header =
            relay.kind === 'fly'
              ? `fly-replay: ${flyReplayHeader(d.target)}`
              : routeHeaderLine(proxyTarget(d.target, self, relay.peers));
          if (header !== null) {
            socket.end(
              `HTTP/1.1 ${REPLAY_STATUS} Conflict\r\n${header}\r\n` +
                'Connection: close\r\nContent-Length: 0\r\n\r\n',
            );
            return;
          }
        }
        next();
      },
      (e: unknown) => {
        console.error('routing an upgrade failed', (e as Error).message);
        socket.destroy();
      },
    );
  });

  const controller = matchMaker.controller;
  const original = controller.invokeMethod.bind(controller);
  controller.invokeMethod = async (method, roomName, clientOptions = {}, authContext) => {
    const req = requestOf(method, roomName, clientOptions);
    const headers = authContext?.headers;
    // A call forwarded by a peer still claims an orphaned match here, but is never sent on again.
    const forwarded = (headers?.get(FORWARDED_HEADER) ?? null) !== null;
    if (req !== null) {
      const d = await resolve(deps, req);
      const relay = deps.relay ?? FLY;
      if (forwarded) return original(method, roomName, clientOptions, authContext);
      if (d.kind === 'replay' && relay.kind === 'proxy' && deps.self !== null) {
        const to = proxyTarget(d.target, deps.self, relay.peers);
        // No peer to reach: serve here, the room decides.
        if (to !== null)
          return relay.forward(to, { method, roomName, options: clientOptions, headers });
      } else if (d.kind === 'replay') {
        const res = responses.getStore();
        if (res !== undefined && !res.headersSent) {
          res.setHeader('fly-replay', flyReplayHeader(d.target));
          throw new ServerError(REPLAY_STATUS, 'served by another machine');
        }
        // No response to mark (not an HTTP request): serve here, the room decides.
      }
    }
    return original(method, roomName, clientOptions, authContext);
  };
  const restore = (): void => {
    controller.invokeMethod = original;
    if (uninstall === restore) uninstall = null;
  };
  uninstall = restore;
  return restore;
}

/**
 * Network audit r2 N9: the peer an API request about this room goes to, or null (answer here). A live room: its live
 * lease. A finished match keeps its results room (rematch, «Реванш разом») on the owner, whose lease is not renewed
 * after the end: the owner is trusted while it is a peer; a room that is gone there answers 404 as here.
 */
export function relayTargetOf(
  row: RouteRow | null,
  self: string,
  peers: readonly string[],
  now: number,
): string | null {
  if (row === null || row.ownerMachine === self || !peers.includes(row.ownerMachine)) return null;
  if (row.status === 'finished') return row.ownerMachine;
  return row.leaseUntil > now ? row.ownerMachine : null;
}
