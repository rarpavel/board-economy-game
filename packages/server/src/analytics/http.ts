/**
 * Analytics API (#100 decisions 3–4):
 * - `POST /api/events` `{ events: [...] }` (bearer session, the user agreed) → 204; 400 for any bad event (the whole
 *   batch), 403 `{ error: 'noConsent' }` without consent. 60 batches per user per hour.
 * - `GET|PUT /api/profile/analytics-consent` `{ consent }` (bearer session): read or set the consent; off also erases
 *   the player's events (З823). A 13–17 player (D765) reads `{ consent: false, allowed: false }`, and turning it on
 *   answers 403 `{ error: 'minor' }`.
 * - `POST /api/counters/{age-gate-blocked|consent-granted|consent-declined|consent-later}` `{ platform }` (no session,
 *   no ids) → 204: anonymous day counters, 20 per IP per hour.
 * With no ANALYTICS_PID_KEY the events are accepted and dropped (204), so clients clear their buffers.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { CounterBody, CounterName, EventBatch } from '@rollisle/protocol';
import { z } from 'zod';
import type { GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { isDeleting } from '../accounts/deleting.ts';
import { isMinor } from '../accounts/minor.ts';
import { metrics } from '../metrics.ts';
import { readBody, send } from '../profile.ts';
import { CLIENT_IP_HEADER, isLoopback, type RateLimitStore } from '../rate-limit.ts';
import { consentOf, countOne, setConsent, type PgAnalytics } from './analytics.ts';

export const EVENTS_PATH = '/api/events';
export const CONSENT_PATH = '/api/profile/analytics-consent';
export const COUNTERS_PATH = /^\/api\/counters\/[a-z-]+$/;

export const BATCH_LIMIT = { windowMs: 60 * 60_000, max: 60 } as const;
export const COUNTER_LIMIT = { windowMs: 60 * 60_000, max: 20 } as const;
/** 50 events of a few hundred bytes. */
const MAX_BATCH_BYTES = 64 * 1024;

const ConsentBody = z.strictObject({ consent: z.boolean() });

export interface AnalyticsDeps {
  readonly auth: GameAuth;
  readonly db: Db;
  readonly limits: RateLimitStore | null;
  /** Null without ANALYTICS_PID_KEY: events are dropped. */
  readonly analytics: PgAnalytics | null;
  readonly now?: () => Date;
}

async function sessionUser(auth: GameAuth, req: IncomingMessage) {
  const headers = new Headers();
  if (req.headers.authorization !== undefined)
    headers.set('authorization', req.headers.authorization);
  const session = await auth.api.getSession({ headers });
  return session?.user ?? null;
}

async function json<T>(req: IncomingMessage, schema: z.ZodType<T>, max: number): Promise<T | null> {
  const raw = await readBody(req, max);
  if (raw === null) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** False when over the limit; a storage error lets the request through (logged), as in #70. */
async function allowed(
  limits: RateLimitStore | null,
  key: string,
  limit: { readonly windowMs: number; readonly max: number },
  now: Date,
): Promise<boolean> {
  if (limits === null) return true;
  try {
    const hit = await limits.hit(key, limit.windowMs, limit.max, now.getTime());
    if (!hit.allowed) metrics.rateLimited.inc('analytics');
    return hit.allowed;
  } catch (e) {
    console.error('analytics rate limit check failed', (e as Error).message);
    return true;
  }
}

export async function handleAnalytics(
  deps: AnalyticsDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const now = (deps.now ?? (() => new Date()))();
    const path = (req.url ?? '').split('?')[0] ?? '';
    const method = req.method ?? 'GET';

    const counter = /^\/api\/counters\/([a-z-]+)$/.exec(path);
    if (counter !== null) {
      if (method !== 'POST') return send(res, 404);
      const name = CounterName.safeParse((counter[1] ?? '').replaceAll('-', '_'));
      if (!name.success) return send(res, 404);
      // The IP only keys the limit; it is never written (decision 6).
      const ip = req.headers[CLIENT_IP_HEADER];
      const key = typeof ip === 'string' ? ip : 'unknown';
      if (!isLoopback(key) && !(await allowed(deps.limits, `counter:${key}`, COUNTER_LIMIT, now)))
        return send(res, 429);
      const body = await json(req, CounterBody, 256);
      if (body === null) return send(res, 400, { error: 'invalid' });
      await countOne(deps.db, name.data, body.platform, now);
      return send(res, 204);
    }

    const user = await sessionUser(deps.auth, req);
    if (user === null) return send(res, 401);
    if (isDeleting(user)) return send(res, 403, { error: 'deleting' });

    if (path === CONSENT_PATH && method === 'GET') {
      const consent = await consentOf(deps.db, user.id, now);
      return send(res, 200, isMinor(user, now) ? { consent, allowed: false } : { consent });
    }
    if (path === CONSENT_PATH && method === 'PUT') {
      const body = await json(req, ConsentBody, 256);
      if (body === null) return send(res, 400, { error: 'invalid' });
      if (body.consent && isMinor(user, now)) return send(res, 403, { error: 'minor' });
      if (!body.consent && deps.analytics !== null) await deps.analytics.withdraw(user.id);
      else await setConsent(deps.db, user.id, body.consent, now);
      return send(res, 204);
    }
    if (path === EVENTS_PATH && method === 'POST') {
      if (!(await allowed(deps.limits, `events:${user.id}`, BATCH_LIMIT, now)))
        return send(res, 429);
      const batch = await json(req, EventBatch, MAX_BATCH_BYTES);
      if (batch === null) return send(res, 400, { error: 'invalid' });
      if (deps.analytics === null) return send(res, 204);
      const ok = await deps.analytics.ingest(user.id, batch.events);
      return ok ? send(res, 204) : send(res, 403, { error: 'noConsent' });
    }
    return send(res, 404);
  } catch (e) {
    console.error('analytics request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
  }
}
