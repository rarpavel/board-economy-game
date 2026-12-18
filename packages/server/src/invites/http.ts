/**
 * Invites API (#99 decisions 1–3):
 * - `POST /api/invites` `{ kind: 'link' | 'code', roomId }` (bearer session, a member of that waiting room)
 *   → `{ id, code, path: '/r/{code}?i={id}' }`; 409 when the room no longer waits or has no code.
 * - `GET  /api/invites/{id}/preview`, `GET /api/rooms/{code}/preview` (no session; for the OG preview function)
 *   → `{ nick, skin, taken, seats }`, `nick` null for a 13–17 host (D191); 404 for an unknown, expired or started one.
 * - `POST /api/invites/{id}/blocked` (no session, no body; the invitee's age gate refused, D148) → 204; the host's
 *   sockets get the `cannotJoin` notice. Nothing about the invitee is stored.
 * Rate limited per IP (previews, blocked) and per user (create) through the #70 store.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Analytics } from '../analytics/analytics.ts';
import type { GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { users } from '../db/schema.ts';
import { isDeleting } from '../accounts/deleting.ts';
import { isMinor } from '../accounts/minor.ts';
import { metrics } from '../metrics.ts';
import { readBody, send } from '../profile.ts';
import { RoomCode } from '@rollisle/protocol';
import { CLIENT_IP_HEADER, isLoopback, LIMITS, type RateLimitStore } from '../rate-limit.ts';
import { createInvite, INVITE_ID, liveInvite } from './invites.ts';

export const INVITES_PATH = /^\/api\/invites(?:\/.*)?$/;
export const ROOM_PREVIEW_PATH = /^\/api\/rooms\/[^/]+\/preview$/;

/** Per IP per minute: previews (crawlers fetch each link once) and age-gate refusals. */
export const PREVIEW_LIMIT = { windowMs: 60_000, max: 60 } as const;
export const BLOCKED_LIMIT = { windowMs: 60_000, max: 10 } as const;
/** Per invite: how often its host can be told «Гравець не може приєднатися» (a shared link must not spam the host). */
export const BLOCKED_PER_INVITE = { windowMs: 10 * 60_000, max: 3 } as const;
/** Per user per minute: new invites. */
export const CREATE_LIMIT = { windowMs: 60_000, max: 20 } as const;
/** A room invite lives as long as a waiting room can (match-room WAITING_ROOM_TTL_MS). */
export const ROOM_INVITE_TTL_MS = 30 * 60 * 1000;
/** The only skin pack until rooms pick one (#119 decision 6). */
export const ROOM_SKIN = 'skin.ua';

const CreateBody = z.strictObject({
  kind: z.enum(['link', 'code']),
  roomId: z.string().min(1).max(64),
});

/** What the API needs from a live room of this process. */
export interface InviteRoom {
  readonly waitingRoom: {
    readonly code: string;
    readonly hostUserId: string | null;
    readonly taken: number;
    readonly seats: number;
  } | null;
  holdsSeat(userId: string): boolean;
  notifyHostCannotJoin(): void;
}

export interface InvitesDeps {
  readonly auth: GameAuth;
  readonly db: Db;
  readonly limits: RateLimitStore | null;
  readonly rooms: {
    byId(roomId: string): InviteRoom | null;
    byCode(code: string): InviteRoom | null;
  };
  readonly now?: () => Date;
  /** #100: invite_created for the host (fire and forget). */
  readonly analytics?: Analytics;
}

async function sessionUser(auth: GameAuth, req: IncomingMessage) {
  const headers = new Headers();
  if (req.headers.authorization !== undefined)
    headers.set('authorization', req.headers.authorization);
  const session = await auth.api.getSession({ headers });
  return session?.user ?? null;
}

/** False when the key is over its limit; a storage error lets the request through (logged), as in #70. */
async function allowed(
  limits: RateLimitStore | null,
  key: string,
  limit: { readonly windowMs: number; readonly max: number },
  now: Date,
): Promise<boolean> {
  if (limits === null) return true;
  try {
    const hit = await limits.hit(key, limit.windowMs, limit.max, now.getTime());
    if (!hit.allowed) metrics.rateLimited.inc('invite');
    return hit.allowed;
  } catch (e) {
    console.error('invite rate limit check failed', (e as Error).message);
    return true;
  }
}

function ipOf(req: IncomingMessage): string {
  const ip = req.headers[CLIENT_IP_HEADER];
  return typeof ip === 'string' ? ip : 'unknown';
}

async function preview(db: Db, room: InviteRoom | null, now: Date) {
  const w = room?.waitingRoom ?? null;
  if (w === null) return null;
  let nick: string | null = null;
  if (w.hostUserId !== null) {
    const [host] = await db
      .select({ nick: users.nick, minorUntil: users.minorUntil })
      .from(users)
      .where(eq(users.id, w.hostUserId));
    if (host !== undefined && !isMinor(host, now)) nick = host.nick;
  }
  return { nick, skin: ROOM_SKIN, taken: w.taken, seats: w.seats };
}

export async function handleInvites(
  deps: InvitesDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const now = (deps.now ?? (() => new Date()))();
    const path = (req.url ?? '').split('?')[0] ?? '';
    const method = req.method ?? 'GET';
    const ip = ipOf(req);
    const byIp = async (
      what: string,
      limit: { readonly windowMs: number; readonly max: number },
    ): Promise<boolean> =>
      isLoopback(ip) || (await allowed(deps.limits, `${what}:${ip}`, limit, now));

    const roomPreview = /^\/api\/rooms\/([^/]+)\/preview$/.exec(path);
    if (roomPreview !== null && method === 'GET') {
      if (!(await byIp('invite-preview', PREVIEW_LIMIT))) return send(res, 429);
      // A miss counts as a failed code join (#70 `codeMiss`), so this route is no faster a code-guessing oracle.
      const loop = isLoopback(ip);
      const missKey = `codeMiss:${ip}`;
      const { windowMs, max } = LIMITS.codeMiss;
      if (!loop && deps.limits !== null) {
        const misses = await deps.limits
          .peek(missKey, windowMs, max, now.getTime())
          .catch((e: unknown) => {
            console.error('code miss check failed', (e as Error).message);
            return { allowed: true, retryAfterMs: 0 };
          });
        if (!misses.allowed) {
          metrics.rateLimited.inc('codeMiss');
          return send(res, 429);
        }
      }
      const code = RoomCode.safeParse(roomPreview[1]);
      const p = code.success ? await preview(deps.db, deps.rooms.byCode(code.data), now) : null;
      if (p === null) {
        if (!loop && deps.limits !== null)
          await deps.limits.hit(missKey, windowMs, max, now.getTime()).catch((e: unknown) => {
            console.error('code miss count failed', (e as Error).message);
          });
        return send(res, 404);
      }
      return send(res, 200, p);
    }
    const one = /^\/api\/invites\/([^/]+)\/(preview|blocked)$/.exec(path);
    if (one !== null) {
      const id = one[1] ?? '';
      if (one[2] === 'preview' && method === 'GET') {
        if (!(await byIp('invite-preview', PREVIEW_LIMIT))) return send(res, 429);
        const invite = INVITE_ID.test(id) ? await liveInvite(deps.db, id, now) : null;
        const p =
          invite === null ? null : await preview(deps.db, deps.rooms.byId(invite.roomId), now);
        return p === null ? send(res, 404) : send(res, 200, p);
      }
      if (one[2] === 'blocked' && method === 'POST') {
        if (!(await byIp('invite-blocked', BLOCKED_LIMIT))) return send(res, 429);
        const invite = INVITE_ID.test(id) ? await liveInvite(deps.db, id, now) : null;
        // The same answer whatever happened: the invitee's device learns nothing about the room.
        if (
          invite !== null &&
          (await allowed(deps.limits, `invite-blocked:${invite.id}`, BLOCKED_PER_INVITE, now))
        )
          deps.rooms.byId(invite.roomId)?.notifyHostCannotJoin();
        return send(res, 204);
      }
      return send(res, 404);
    }
    if (path === '/api/invites' && method === 'POST') {
      const user = await sessionUser(deps.auth, req);
      if (user === null) return send(res, 401);
      if (isDeleting(user)) return send(res, 403, { error: 'deleting' });
      if (!(await allowed(deps.limits, `invite-create:${user.id}`, CREATE_LIMIT, now)))
        return send(res, 429);
      const raw = await readBody(req, 1024);
      let body: z.infer<typeof CreateBody> | null = null;
      try {
        const parsed = raw === null ? null : CreateBody.safeParse(JSON.parse(raw));
        body = parsed?.success === true ? parsed.data : null;
      } catch {
        body = null;
      }
      if (body === null) return send(res, 400, { error: 'invalid' });
      const room = deps.rooms.byId(body.roomId);
      if (room === null || !room.holdsSeat(user.id)) return send(res, 403, { error: 'notMember' });
      const w = room.waitingRoom;
      if (w === null) return send(res, 409, { error: 'notWaiting' });
      const id = await createInvite(deps.db, {
        kind: body.kind,
        roomId: body.roomId,
        createdBy: user.id,
        expiresAt: new Date(now.getTime() + ROOM_INVITE_TTL_MS),
      });
      void deps.analytics?.track(
        user.id,
        'invite_created',
        { kind: body.kind, invite_id: id },
        now,
      );
      return send(res, 200, { id, code: w.code, path: `/r/${w.code}?i=${id}` });
    }
    return send(res, 404);
  } catch (e) {
    console.error('invites request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
  }
}
