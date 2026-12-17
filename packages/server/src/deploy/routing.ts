/**
 * Routing while two machines run during a deploy (spec #72 decision 3, D81, D91, ADR 0006 «Routing on Fly.io»): before
 * Colyseus handles a matchmaking request or a WebSocket upgrade that names a match, the machine checks who owns it in
 * `matches` and, when it is another live machine, answers with a `fly-replay` header so the Fly proxy sends the
 * request there. A draining machine sends new matches elsewhere. Without FLY_MACHINE_ID (local play, tests) every
 * request is served here.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { matchMaker, ServerError, type Server } from '@colyseus/core';
import { JoinByCodeOptions } from '@rollisle/protocol';
import type { MatchStatus } from '../db/schema.ts';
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
  /** FLY_MACHINE_ID; null = not on Fly, nothing to route. */
  readonly self: string | null;
  readonly draining: boolean;
  /** This process holds the room (by id or by code). */
  readonly local: boolean;
  readonly row: RouteRow | null;
  readonly now: number;
}

const SERVE: RouteDecision = { kind: 'serve' };
const ELSEWHERE: RouteDecision = { kind: 'replay', target: 'elsewhere' };

export function decideRoute(req: RouteRequest, ctx: RouteContext): RouteDecision {
  if (ctx.self === null || ctx.local) return SERVE;
  if (req.kind === 'create') return ctx.draining ? ELSEWHERE : SERVE;
  const row = ctx.row;
  if (row === null || row.ownerMachine === ctx.self) return SERVE;
  const leaseLive = row.leaseUntil > ctx.now;
  if (leaseLive) return { kind: 'replay', target: { instance: row.ownerMachine } };
  // The owner is gone. A waiting room dies with its machine (the room answers 404); a live match is claimed (#64).
  if (req.kind === 'code' || row.status === 'waiting') return SERVE;
  if (row.status !== 'playing' && row.status !== 'paused') return SERVE;
  return ctx.draining ? ELSEWHERE : { kind: 'claim' };
}

export function flyReplayHeader(target: 'elsewhere' | { readonly instance: string }): string {
  return target === 'elsewhere' ? 'elsewhere=true' : `instance=${target.instance}`;
}

export type ClaimOutcome = 'restored' | 'taken' | 'gone';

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
}

/** Status of the matchmaking answer that carries `fly-replay`; the proxy replays it, the client never sees it. */
const REPLAY_STATUS = 409;
/** Colyseus WebSocket path: `/<processId>/<roomId>`. */
const UPGRADE_PATH = /^\/[a-zA-Z0-9_-]+\/([a-zA-Z0-9_-]+)$/;
/** Match ids are UUIDs (ADR 0006 §1); anything else is not looked up (the room answers 404). */
const MATCH_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    if (deps.self === null || m?.[1] === undefined) {
      next();
      return;
    }
    const matchId = m[1];
    resolve(deps, { kind: 'match', matchId }).then(
      (d) => {
        if (socket.destroyed) return;
        if (d.kind === 'replay') {
          socket.end(
            `HTTP/1.1 ${REPLAY_STATUS} Conflict\r\nfly-replay: ${flyReplayHeader(d.target)}\r\n` +
              'Connection: close\r\nContent-Length: 0\r\n\r\n',
          );
          return;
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
    if (req !== null) {
      const d = await resolve(deps, req);
      if (d.kind === 'replay') {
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
