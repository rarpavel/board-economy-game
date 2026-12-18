/**
 * Friends API (#110 decisions 3–6, 8), all on the bearer session; guests too (decision 1):
 * - `GET  /api/friends` → `{ code, tag, friends, incoming }`
 * - `POST /api/friends/requests` `{ source: 'after_game', toUserId, matchId }` | `{ source: 'code' | 'link', code }`
 *   → `{ ok: 'sent' | 'accepted' }` or 409 `{ refused }` (a block answers like an unknown code)
 * - `POST /api/friends/requests/{id}/accept|decline`, `DELETE /api/friends/{userId}`
 * - `GET  /api/friends/recent` → `{ players }` (last 10 matches)
 * - `POST /api/blocks` `{ userId }`, `POST /api/reports` `{ userId, kind, matchId? }`
 * - `PUT  /api/profile/show-online` `{ show }`
 * Each call counts as activity for the status. Code requests: 10 a minute per user (#70 store).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Analytics } from '../analytics/analytics.ts';
import type { GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { friendRequests, users } from '../db/schema.ts';
import { readBody, send } from '../profile.ts';
import { metrics } from '../metrics.ts';
import type { RateLimitStore } from '../rate-limit.ts';
import { isDeleting } from '../accounts/deleting.ts';
import { isMinor } from '../accounts/minor.ts';
import {
  block,
  codeOf,
  decide,
  friendsOf,
  incomingOf,
  recentPlayers,
  removeFriend,
  report,
  sendRequest,
  touch,
} from './friends.ts';

export const FRIENDS_PATH = /^\/api\/friends(?:\/.*)?$/;
export const BLOCKS_PATH = '/api/blocks';
export const REPORTS_PATH = '/api/reports';
export const SHOW_ONLINE_PATH = '/api/profile/show-online';

/** Spec 110 decision 3: code lookups per user per minute. */
export const CODE_LOOKUPS = { windowMs: 60_000, max: 10 } as const;

const Id = z.string().min(1).max(64);
const FriendSource = z.enum(['after_game', 'code', 'link']);
const Uuid = z.uuid();
const RequestBody = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('after_game'), toUserId: Id, matchId: Uuid }),
  z.strictObject({ source: z.enum(['code', 'link']), code: z.string().min(1).max(16) }),
]);
const UserBody = z.strictObject({ userId: Id });
const ReportBody = z.strictObject({
  userId: Id,
  kind: z.enum(['nick', 'request', 'invite']),
  matchId: Uuid.optional(),
});
const ShowBody = z.strictObject({ show: z.boolean() });

async function userOf(auth: GameAuth, req: IncomingMessage) {
  const headers = new Headers();
  if (req.headers.authorization !== undefined)
    headers.set('authorization', req.headers.authorization);
  const session = await auth.api.getSession({ headers });
  return session?.user ?? null;
}

async function json<T>(req: IncomingMessage, schema: z.ZodType<T>): Promise<T | null> {
  const raw = await readBody(req, 1024);
  if (raw === null) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export interface FriendsDeps {
  readonly auth: GameAuth;
  readonly db: Db;
  readonly limits: RateLimitStore | null;
  readonly now?: () => Date;
  /** Holds a seat in a live room of this server (decision 6: a socket counts as «у мережі»). */
  readonly connected?: (userId: string) => boolean;
  /** #100: friend_request / friend_added / block / report, for the acting user (fire and forget). */
  readonly analytics?: Analytics;
}

/** Routes every friends, blocks, reports and show-online request; answers 404 for an unknown path. */
export async function handleFriends(
  deps: FriendsDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const now = (deps.now ?? (() => new Date()))();
    const user = await userOf(deps.auth, req);
    if (user === null) return send(res, 401);
    if (isDeleting(user)) return send(res, 403, { error: 'deleting' });
    const me = user.id;
    const { db } = deps;
    await touch(db, me, now);
    const path = (req.url ?? '').split('?')[0] ?? '';
    const method = req.method ?? 'GET';

    if (path === '/api/friends' && method === 'GET') {
      const { code, tag } = await codeOf(db, me);
      return send(res, 200, {
        code,
        tag,
        friends: await friendsOf(db, me, now, deps.connected),
        incoming: await incomingOf(db, me, now),
      });
    }
    if (path === '/api/friends/recent' && method === 'GET') {
      return send(res, 200, { players: await recentPlayers(db, me, now) });
    }
    if (path === '/api/friends/requests' && method === 'POST') {
      const body = await json(req, RequestBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      if (body.source !== 'after_game' && deps.limits !== null) {
        const hit = await deps.limits.hit(
          `friend-code:${me}`,
          CODE_LOOKUPS.windowMs,
          CODE_LOOKUPS.max,
          now.getTime(),
        );
        if (!hit.allowed) {
          metrics.rateLimited.inc('friendCode');
          return send(res, 429);
        }
      }
      const result = await sendRequest(db, me, body, now);
      if ('ok' in result) {
        const name = result.ok === 'sent' ? 'friend_request' : 'friend_added';
        void deps.analytics?.track(me, name, { source: body.source }, now);
      }
      return 'ok' in result ? send(res, 200, result) : send(res, 409, result);
    }
    const decision =
      /^\/api\/friends\/requests\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(accept|decline)$/.exec(
        path,
      );
    if (decision !== null && method === 'POST') {
      const requestId = decision[1] ?? '';
      const accept = decision[2] === 'accept';
      const ok = await decide(db, me, requestId, accept, now);
      if (ok && accept && deps.analytics !== undefined) {
        // Detached: the friendship is already committed, so the event lookup must not touch the answer.
        const analytics = deps.analytics;
        void (async () => {
          try {
            const [r] = await db
              .select({ source: friendRequests.source })
              .from(friendRequests)
              .where(eq(friendRequests.id, requestId));
            const source = FriendSource.safeParse(r?.source);
            if (source.success)
              await analytics.track(me, 'friend_added', { source: source.data }, now);
          } catch (e) {
            console.error('friend_added event failed', (e as Error).message);
          }
        })();
      }
      return send(res, ok ? 200 : 404);
    }
    const friend = /^\/api\/friends\/([^/]{1,64})$/.exec(path);
    if (friend !== null && method === 'DELETE') {
      let other: string;
      try {
        other = decodeURIComponent(friend[1] ?? '');
      } catch {
        return send(res, 400, { error: 'invalid' });
      }
      await removeFriend(db, me, other);
      return send(res, 200);
    }
    if (path === BLOCKS_PATH && method === 'POST') {
      const body = await json(req, UserBody);
      if (body === null || body.userId === me) return send(res, 400, { error: 'invalid' });
      const [target] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, body.userId));
      if (target === undefined) return send(res, 404);
      // The API has no source yet, so every block counts as `nick` (request/invite blocks come with their UI).
      if (await block(db, me, body.userId, now))
        void deps.analytics?.track(me, 'block', { target: 'nick' }, now);
      return send(res, 200);
    }
    if (path === REPORTS_PATH && method === 'POST') {
      const body = await json(req, ReportBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      const ok = await report(db, me, body.userId, body.kind, body.matchId ?? null, now);
      if (ok) void deps.analytics?.track(me, 'report', { target: body.kind }, now);
      return send(res, ok ? 200 : 404);
    }
    if (path === SHOW_ONLINE_PATH && method === 'PUT') {
      const body = await json(req, ShowBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      // D191: a 13–17 player's status stays off (#121 owns the rest of the minor defaults).
      if (body.show && isMinor(user, now)) return send(res, 409, { error: 'minor' });
      await db.update(users).set({ showOnline: body.show }).where(eq(users.id, me));
      return send(res, 200, { show: body.show });
    }
    return send(res, 404);
  } catch (e) {
    console.error('friends request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
