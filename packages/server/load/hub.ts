/**
 * Spec #127 decision 2, the HTTP half of the `release` scenario: what a player's browser calls around a match besides
 * the room. Before the room: `GET /api/me`, `GET /api/config`; on the hub: friends, items, inbox; as a consenting
 * player (#100) one analytics batch. Public HTTP routes only; latency and 5xx answers go into the run's stats.
 */
import { randomUUID } from 'node:crypto';
import { PROTOCOL_VERSION } from '@rollisle/protocol';

export interface HttpStats {
  /** Request → answer, ms, every call. */
  readonly httpMs: number[];
  /** Error answers (4xx, 5xx) and failed requests, by path: the scenario sends only valid calls. */
  readonly httpErrors: Map<string, number>;
}

export function newHttpStats(): HttpStats {
  return { httpMs: [], httpErrors: new Map() };
}

async function call(
  stats: HttpStats,
  endpoint: string,
  token: string,
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<void> {
  const t0 = performance.now();
  let failed: boolean;
  try {
    const res = await fetch(`${endpoint}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    await res.arrayBuffer();
    failed = res.status >= 400;
  } catch {
    failed = true;
  }
  stats.httpMs.push(performance.now() - t0);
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
