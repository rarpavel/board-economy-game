/**
 * Spec #127 decision 2, the HTTP half of the `release` scenario: what a player's browser calls around a match besides
 * the room. Before the room: `GET /api/me`, `GET /api/config`; on the hub: friends, items, inbox; as a consenting
 * player (#100) one analytics batch. Public HTTP routes only; latency and 5xx answers go into the run's stats.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { CALL_ID } from './server-times.ts';

/** One call: when it was sent (performance.now()), what, how long and how it ended (status 0 = no answer). */
export interface HttpCall {
  readonly at: number;
  /** In the call's query: finds it in the access log (server-times.ts). */
  readonly id: string;
  readonly method: string;
  readonly path: string;
  readonly ms: number;
  readonly status: number;
}

export interface HttpStats {
  /** Request → answer, ms, every call. */
  readonly httpMs: number[];
  /** Error answers (4xx, 5xx) and failed requests, by path: the scenario sends only valid calls. */
  readonly httpErrors: Map<string, number>;
  /** Every call with its time and path, in the order they ended: the slow ones can be placed (#127). */
  readonly calls: HttpCall[];
}

export function newHttpStats(): HttpStats {
  return { httpMs: [], httpErrors: new Map(), calls: [] };
}

async function call(
  stats: HttpStats,
  endpoint: string,
  token: string,
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<void> {
  const id = randomBytes(8).toString('hex');
  const t0 = performance.now();
  let failed: boolean;
  let status = 0;
  try {
    const res = await fetch(`${endpoint}${path}?${CALL_ID}=${id}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    await res.arrayBuffer();
    status = res.status;
    failed = res.status >= 400;
  } catch {
    failed = true;
  }
  const ms = performance.now() - t0;
  stats.httpMs.push(ms);
  stats.calls.push({ at: t0, id, method, path, ms, status });
  if (failed) stats.httpErrors.set(path, (stats.httpErrors.get(path) ?? 0) + 1);
}

/** Before a match: what the app asks when it opens. */
export async function openApp(stats: HttpStats, endpoint: string, token: string): Promise<void> {
  await Promise.all([
    call(stats, endpoint, token, '/api/me'),
    call(stats, endpoint, token, '/api/config'),
  ]);
  await call(stats, endpoint, token, '/api/profile/analytics-consent', 'PUT', { consent: true });
}

/** After a match: the hub screens and one analytics batch (the client flushes its buffer on the hub). */
export async function visitHub(stats: HttpStats, endpoint: string, token: string): Promise<void> {
  await Promise.all([
    call(stats, endpoint, token, '/api/friends'),
    call(stats, endpoint, token, '/api/items'),
    call(stats, endpoint, token, '/api/inbox'),
  ]);
  await call(stats, endpoint, token, '/api/events', 'POST', {
    events: [
      {
        name: 'app_open',
        ts: Date.now(),
        session_id: randomUUID().replaceAll('-', ''),
        platform: 'web',
        app_version: `load-${PROTOCOL_VERSION}`,
        locale: 'uk',
        props: { is_new: false, days_since_last: 0, entry: 'direct' },
      },
    ],
  });
}
