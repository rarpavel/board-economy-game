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
import { REMATCH_PATH } from './rematch-elsewhere.ts';

export const HEALTH_PATH = '/healthz';
export const ACCEPTING_PATH = '/healthz/accepting';
export const DRAIN_PATH = '/internal/drain';

export interface OpsDeps {
  /** INTERNAL_TOKEN; null = the drain route does not exist. */
  readonly token: string | null;
  readonly storageHealthy: () => boolean;
  readonly draining: () => boolean;
  readonly drain: () => void;
  /**
   * Network audit r2 N5: makes a rematch room for a draining peer (`POST /internal/rematch`, same bearer); resolves
   * the room id. Absent = the route does not exist.
   */
  readonly rematch?: (body: unknown) => Promise<string>;
}

/** Network audit r2 N5: the largest rematch body read (a few members and settings). */
const MAX_REMATCH_BODY = 16 * 1024;

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_REMATCH_BODY) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown);
      } catch (e) {
        reject(e as Error);
      }
    });
    req.on('error', reject);
  });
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
    const rematch = deps.rematch;
    if (path === REMATCH_PATH && token !== null && rematch !== undefined) {
      if (req.headers['fly-client-ip'] !== undefined) answer(res, 404, 'not found');
      else if (req.method !== 'POST') answer(res, 405, 'method not allowed');
      else if (!bearerMatches(req, token)) answer(res, 401, 'unauthorized');
      else if (deps.draining()) answer(res, 503, 'draining');
      else {
        readJson(req)
          .then((body) => rematch(body))
          .then(
            (roomId) => {
              res.writeHead(200, {
                'content-type': 'application/json',
                'cache-control': 'no-store',
              });
              res.end(JSON.stringify({ roomId }));
            },
            (e: unknown) => {
              console.error('rematch for a peer failed', (e as Error).message);
              if (!res.headersSent) answer(res, 503, 'rematch failed');
            },
          );
        return;
      }
      req.resume();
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
