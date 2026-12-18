/**
 * Web push API (#120 decisions 1, 2, 8):
 * - `GET /api/push/key` (no session) → `{ publicKey }` (VAPID, for `pushManager.subscribe`); 404 when push is off.
 * - `POST /api/push/subscriptions` (bearer session) `{ endpoint, keys: { p256dh, auth } }` (the browser's
 *   `PushSubscription.toJSON()`; other fields are ignored) → 204. One row per endpoint: a browser that signs in as
 *   another user moves to that user. Only endpoints of known push services (400 otherwise). At most 10 per user, the
 *   oldest go.
 * - `DELETE /api/push/subscriptions` `{ endpoint }` → 204 (this browser); `{ all: true }` → 204 («Вимкнути все»).
 * - `GET /api/push/prefs` → `{ friends, weekly, yourTurn, subscribed }`; `PUT` with any of the three booleans → the
 *   same. `subscribed` = the user has at least one browser subscribed. `minor: true` is added for 13–17 (D191) so the
 *   client hides the push offer card; absent = not a minor (the shape for adults stays as it was).
 * Per user 30 requests a minute through the #70 store.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { pushPrefs, pushSubscriptions } from '../db/schema.ts';
import { metrics } from '../metrics.ts';
import { readBody, send } from '../profile.ts';
import { isMinor } from '../accounts/minor.ts';
import type { RateLimitStore } from '../rate-limit.ts';
import { isPushEndpoint } from './transport.ts';

export const PUSH_PATH = /^\/api\/push\/(?:key|subscriptions|prefs)$/;
export const MAX_SUBSCRIPTIONS = 10;
export const PUSH_LIMIT = { windowMs: 60_000, max: 30 } as const;

/** Base64url keys of the browser: p256dh is a 65-byte point (87 chars), auth 16 bytes (22 chars). */
const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

const Subscribe = z.object({
  endpoint: z.string().max(2048).refine(isPushEndpoint),
  keys: z.object({
    p256dh: z.string().min(80).max(100).regex(B64URL),
    auth: z.string().min(16).max(32).regex(B64URL),
  }),
});

const Unsubscribe = z.union([
  z.strictObject({ endpoint: z.string().max(2048) }),
  z.strictObject({ all: z.literal(true) }),
]);

const Prefs = z
  .strictObject({
    friends: z.boolean().optional(),
    weekly: z.boolean().optional(),
    yourTurn: z.boolean().optional(),
  })
  .refine((p) => Object.keys(p).length > 0);

export interface PushDeps {
  readonly auth: GameAuth;
  readonly db: Db;
  readonly limits: RateLimitStore | null;
  /** VAPID public key; null = push is not configured (the routes answer 404). */
  readonly publicKey: string | null;
  readonly now?: () => Date;
}

function parse<T>(schema: z.ZodType<T>, raw: string | null): T | null {
  if (raw === null) return null;
  try {
    const r = schema.safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

async function prefsOf(db: Db, userId: string) {
  const [p] = await db.select().from(pushPrefs).where(eq(pushPrefs.userId, userId));
  const [n] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return {
    friends: p?.friends ?? true,
    weekly: p?.weekly ?? true,
    yourTurn: p?.yourTurn ?? true,
    subscribed: (n?.n ?? 0) > 0,
  };
}

export async function handlePush(
  deps: PushDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const path = (req.url ?? '').split('?')[0] ?? '';
    const method = req.method ?? 'GET';
    if (deps.publicKey === null) return send(res, 404);
    if (path === '/api/push/key') {
      return method === 'GET' ? send(res, 200, { publicKey: deps.publicKey }) : send(res, 404);
    }
    const headers = new Headers();
    if (req.headers.authorization !== undefined)
      headers.set('authorization', req.headers.authorization);
    const user = (await deps.auth.api.getSession({ headers }))?.user ?? null;
    if (user === null) return send(res, 401);
    const now = (deps.now ?? (() => new Date()))();
    if (deps.limits !== null) {
      const hit = await deps.limits
        .hit(`push:${user.id}`, PUSH_LIMIT.windowMs, PUSH_LIMIT.max, now.getTime())
        .catch((e: unknown) => {
          console.error('push rate limit check failed', (e as Error).message);
          return { allowed: true, retryAfterMs: 0 };
        });
      if (!hit.allowed) {
        metrics.rateLimited.inc('push');
        return send(res, 429);
      }
    }
    const db = deps.db;

    if (path === '/api/push/subscriptions' && method === 'POST') {
      const body = parse(Subscribe, await readBody(req, 4096));
      if (body === null) return send(res, 400, { error: 'invalid' });
      const ua = req.headers['user-agent'];
      const userAgent = typeof ua === 'string' ? ua.slice(0, 256) : null;
      await db.transaction(async (tx) => {
        await tx
          .insert(pushSubscriptions)
          .values({
            userId: user.id,
            endpoint: body.endpoint,
            p256dh: body.keys.p256dh,
            auth: body.keys.auth,
            userAgent,
            createdAt: now,
          })
          .onConflictDoUpdate({
            target: pushSubscriptions.endpoint,
            set: {
              userId: user.id,
              p256dh: body.keys.p256dh,
              auth: body.keys.auth,
              userAgent,
              createdAt: now,
              failures: 0,
            },
          });
        const rows = await tx
          .select({ id: pushSubscriptions.id })
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.userId, user.id))
          .orderBy(asc(pushSubscriptions.createdAt), asc(pushSubscriptions.id));
        const extra = rows.slice(0, Math.max(0, rows.length - MAX_SUBSCRIPTIONS)).map((r) => r.id);
        if (extra.length > 0)
          await tx.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, extra));
      });
      return send(res, 204);
    }
    if (path === '/api/push/subscriptions' && method === 'DELETE') {
      const body = parse(Unsubscribe, await readBody(req, 4096));
      if (body === null) return send(res, 400, { error: 'invalid' });
      await db
        .delete(pushSubscriptions)
        .where(
          'all' in body
            ? eq(pushSubscriptions.userId, user.id)
            : and(
                eq(pushSubscriptions.userId, user.id),
                eq(pushSubscriptions.endpoint, body.endpoint),
              ),
        );
      return send(res, 204);
    }
    const prefsView = async () => ({
      ...(await prefsOf(db, user.id)),
      ...(isMinor(user, now) ? { minor: true } : {}),
    });
    if (path === '/api/push/prefs' && method === 'GET') {
      return send(res, 200, await prefsView());
    }
    if (path === '/api/push/prefs' && method === 'PUT') {
      const body = parse(Prefs, await readBody(req, 1024));
      if (body === null) return send(res, 400, { error: 'invalid' });
      await db
        .insert(pushPrefs)
        .values({ userId: user.id, ...body })
        .onConflictDoUpdate({ target: pushPrefs.userId, set: body });
      return send(res, 200, await prefsView());
    }
    return send(res, 404);
  } catch (e) {
    console.error('push request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
  }
}
