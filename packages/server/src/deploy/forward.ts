/**
 * The proxy relay of the VPS (ADR 0009): a matchmaking call for a match of the other server container is made again
 * on that container over the private Docker network, and its answer (seat reservation or error) goes back to the
 * client as if this container had answered. The client then opens the WebSocket; Caddy replays that upgrade to the
 * owner (`x-rollisle-route`).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ServerError } from '@colyseus/core';
import { FORWARDED_HEADER, type ForwardCall } from './routing.ts';

/** Request headers the target needs: session, origin checks, the client IP for its limits, the agent. */
const PASSED = [
  'authorization',
  'cookie',
  'origin',
  'user-agent',
  'x-forwarded-for',
  'x-real-ip',
] as const;
const TIMEOUT_MS = 10_000;
const PEER_MATCH_TIMEOUT_MS = 3_000;
/** Instance ids are Docker service names: they become a host name here. */
export const INSTANCE_ID = /^[a-z][a-z0-9-]{0,62}$/;

export function forwardMatchmaking(
  port: number,
  fetchFn: typeof fetch = fetch,
): (instance: string, call: ForwardCall) => Promise<unknown> {
  return async (instance, call) => {
    if (!INSTANCE_ID.test(instance)) throw new ServerError(503, 'match server unavailable');
    const headers = new Headers({ 'content-type': 'application/json', [FORWARDED_HEADER]: '1' });
    for (const name of PASSED) {
      const v = call.headers?.get(name);
      if (v !== null && v !== undefined) headers.set(name, v);
    }
    const url =
      `http://${instance}:${port}/matchmake/` +
      `${encodeURIComponent(call.method)}/${encodeURIComponent(call.roomName)}`;
    let res: Response;
    try {
      res = await fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(call.options ?? {}),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      console.error(`forward to ${instance} failed`, (e as Error).message);
      throw new ServerError(503, 'match server unavailable');
    }
    const body: unknown = await res.json().catch(() => null);
    if (res.ok && body !== null && typeof body === 'object') return body;
    const err = (body ?? {}) as { code?: unknown; error?: unknown };
    throw new ServerError(
      typeof err.code === 'number' ? err.code : res.status,
      typeof err.error === 'string' ? err.error : 'match server error',
    );
  };
}

/** INSTANCE_PEERS: comma-separated instance ids; malformed entries are dropped with a warning. */
export function peersFromEnv(value: string | null): string[] {
  if (value === null) return [];
  const peers = value
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');
  const bad = peers.filter((p) => !INSTANCE_ID.test(p));
  if (bad.length > 0) console.warn(`INSTANCE_PEERS: ignoring ${bad.join(', ')}`);
  return peers.filter((p) => INSTANCE_ID.test(p));
}

/**
 * Network audit r2 N1: asks another server container which of its matches this session can come back to
 * (`GET /api/me/match` there, marked as forwarded so it answers from its own rooms only). Null when it has none or
 * cannot be asked: the hub then shows no return card, as before.
 */
export function askPeerMatch(
  port: number,
  fetchFn: typeof fetch = fetch,
): (instance: string, authorization: string) => Promise<string | null> {
  return async (instance, authorization) => {
    if (!INSTANCE_ID.test(instance)) return null;
    try {
      const res = await fetchFn(`http://${instance}:${port}/api/me/match`, {
        headers: { authorization, [FORWARDED_HEADER]: '1' },
        // The hub waits for this answer (and polls it while a transfer code is shown): shorter than matchmaking.
        signal: AbortSignal.timeout(PEER_MATCH_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { matchId?: unknown };
      return typeof body.matchId === 'string' ? body.matchId : null;
    } catch (e) {
      console.error(`asking ${instance} for a match failed`, (e as Error).message);
      return null;
    }
  };
}

/** What the other container answers to `GET /api/me/match`: its match or waiting room (network audit r3 M1). */
export interface PeerReturn {
  readonly matchId: string;
  readonly waiting: boolean;
}

/** As `askPeerMatch`, keeping whether the peer's room is a waiting room (network audit r3 M1). */
export function askPeerReturn(
  port: number,
  fetchFn: typeof fetch = fetch,
): (instance: string, authorization: string) => Promise<PeerReturn | null> {
  return async (instance, authorization) => {
    if (!INSTANCE_ID.test(instance)) return null;
    try {
      const res = await fetchFn(`http://${instance}:${port}/api/me/match`, {
        headers: { authorization, [FORWARDED_HEADER]: '1' },
        signal: AbortSignal.timeout(PEER_MATCH_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { matchId?: unknown; waiting?: unknown };
      return typeof body.matchId === 'string'
        ? { matchId: body.matchId, waiting: body.waiting === true }
        : null;
    } catch (e) {
      console.error(`asking ${instance} for a match failed`, (e as Error).message);
      return null;
    }
  };
}

/**
 * Network audit r7 M2 (spec §25 З393): whether this session holds a seat in a room of another server container
 * (`GET /api/me/seat` there): during a rollout a match plays on the old slot while new requests reach the new one.
 */
export type SeatElsewhere = (authorization: string) => Promise<boolean>;

/**
 * Network audit r7 M2: asks one peer `GET /api/me/seat`. False when it has none or cannot be asked (a slot that is
 * gone holds no seat), so a refusal never hangs on a dead peer.
 */
export function askPeerSeat(
  port: number,
  fetchFn: typeof fetch = fetch,
): (instance: string, authorization: string) => Promise<boolean> {
  return async (instance, authorization) => {
    if (!INSTANCE_ID.test(instance)) return false;
    try {
      const res = await fetchFn(`http://${instance}:${port}/api/me/seat`, {
        headers: { authorization, [FORWARDED_HEADER]: '1' },
        signal: AbortSignal.timeout(PEER_MATCH_TIMEOUT_MS),
      });
      if (!res.ok) return false;
      const body = (await res.json()) as { holds?: unknown };
      return body.holds === true;
    } catch (e) {
      console.error(`asking ${instance} for a seat failed`, (e as Error).message);
      return false;
    }
  };
}

/** Network audit r2 N9: how long a relayed API request may take on the peer. */
export const RELAY_TIMEOUT_MS = 10_000;

/**
 * Network audit r2 N9: an API request about a room of the other server container («Покликати друга», «Реванш
 * разом», an invite preview during a rollout) is made again there, and its answer goes back as is. `body` is what the
 * handler already read. Resolves false when the peer gave no answer, so the caller answers as before.
 */
export function relayHttp(
  port: number,
  fetchFn: typeof fetch = fetch,
): (
  instance: string,
  req: IncomingMessage,
  res: ServerResponse,
  body: string | null,
) => Promise<boolean> {
  return async (instance, req, res, body) => {
    if (!INSTANCE_ID.test(instance) || req.headers[FORWARDED_HEADER] !== undefined) return false;
    const headers = new Headers({ [FORWARDED_HEADER]: '1' });
    for (const name of [...PASSED, 'content-type'] as const) {
      const v = req.headers[name];
      if (typeof v === 'string') headers.set(name, v);
    }
    const method = req.method ?? 'GET';
    let answer: Response;
    try {
      answer = await fetchFn(`http://${instance}:${port}${req.url ?? '/'}`, {
        method,
        headers,
        ...(body === null || method === 'GET' || method === 'HEAD' ? {} : { body }),
        signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
      });
    } catch (e) {
      console.error(`relay to ${instance} failed`, (e as Error).message);
      return false;
    }
    let text: string;
    try {
      text = await answer.text();
    } catch (e) {
      console.error(`relay answer from ${instance} lost`, (e as Error).message);
      return false;
    }
    const type = answer.headers.get('content-type');
    res.writeHead(answer.status, {
      ...(type === null ? {} : { 'content-type': type }),
      'cache-control': 'no-store',
    });
    res.end(text);
    return true;
  };
}
