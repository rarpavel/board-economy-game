/**
 * Operations routes of the game server (spec #72): `GET /healthz` for the Fly health check (process up, storage
 * answers, not draining), `GET /healthz/accepting` for Caddy on the VPS (ADR 0009: new players go to the container
 * that is not draining; storage trouble does not take the container out, its matches still need it) and
 * `POST /internal/drain` for the deploy script (bearer INTERNAL_TOKEN). Answered before Colyseus and Better Auth see
 * the request.
 */
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Server } from '@colyseus/core';
import { httpServerOf, interceptHttp, pathOf } from './http-server.ts';

export const HEALTH_PATH = '/healthz';
export const ACCEPTING_PATH = '/healthz/accepting';
export const DRAIN_PATH = '/internal/drain';

export interface OpsDeps {
  /** INTERNAL_TOKEN; null = the drain route does not exist. */
  readonly token: string | null;
  readonly storageHealthy: () => boolean;
  readonly draining: () => boolean;
  readonly drain: () => void;
}

function answer(res: ServerResponse, status: number, body: string): void {
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function bearerMatches(req: IncomingMessage, token: string): boolean {
  const header = req.headers.authorization ?? '';
  const given = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function installOpsRoutes(server: Server, deps: OpsDeps): void {
  const token = deps.token === null || deps.token === '' ? null : deps.token;
  interceptHttp(httpServerOf(server), (event, args, next) => {
    if (event !== 'request') {
      next();
      return;
    }
    const req = args[0] as IncomingMessage;
    const res = args[1] as ServerResponse;
    const path = pathOf(req);
    if (path === HEALTH_PATH) {
      if (deps.draining()) answer(res, 503, 'draining');
      else if (!deps.storageHealthy()) answer(res, 503, 'storage unavailable');
      else answer(res, 200, 'ok');
      return;
    }
    if (path === ACCEPTING_PATH) {
      if (deps.draining()) answer(res, 503, 'draining');
      else answer(res, 200, 'accepting');
      return;
    }
    if (path !== DRAIN_PATH || token === null) {
      next();
      return;
    }
    // The deploy script calls it over Fly's private network; the edge proxy adds fly-client-ip to public requests.
    if (req.headers['fly-client-ip'] !== undefined) answer(res, 404, 'not found');
    else if (req.method !== 'POST') answer(res, 405, 'method not allowed');
    else if (!bearerMatches(req, token)) answer(res, 401, 'unauthorized');
    else {
      deps.drain();
      answer(res, 202, 'draining');
    }
    req.resume();
  });
}
