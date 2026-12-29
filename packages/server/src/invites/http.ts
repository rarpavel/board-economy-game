/**
 * Invites API (#99 decisions 1–3):
 * - `POST /api/invites` `{ kind: 'link' | 'code', roomId }` (bearer session, a member of that waiting room)
 *   → `{ id, code, path: '/r/{code}?i={id}' }`; 409 when the room no longer waits or has no code.
 * - `GET  /api/invites/{id}/preview`, `GET /api/rooms/{code}/preview` (no session; for the OG preview function)
 *   → `{ nick, skin, taken, seats }`, `nick` null for a 13–17 host (D191); 404 for an unknown, expired or started one.
 * - `POST /api/invites/{id}/blocked` (no session, no body; the invitee's age gate refused, D148) → 204; the host's
 *   sockets get the `cannotJoin` notice. Nothing about the invitee is stored.
 * - #99 part 2 «Покликати друга» (decision 4): `POST /api/invites` `{ kind: 'call_friend', roomId, seat }` (a person
 *   of that running match, `seat` a bot's seat while the clock is under half of the limit) → `{ id, path: '/c/{id}' }`; 409
 *   `notCallable` otherwise. `GET /api/invites/{id}` (bearer session; the invitee after onboarding) →
 *   `{ kind: 'call_friend', matchId }` or `{ kind: 'link' | 'code', code }`; 404 for an unknown, used or expired one.
 *   The client then joins with `joinById(matchId, { protocolVersion, matchId, invite: id })`.
 * - #99 «Реванш разом» (D19): `POST /api/invites` `{ kind: 'rematch', roomId }` (a person of that match, after
 *   half of the clock or on its results screen before the vote is decided, while a bot seat is left) → `{ id, path: '/c/{id}' }`;
 *   409 `notInvitable` otherwise. The link is reusable until the seats are gone. `GET /api/invites/{id}` →
 *   `{ kind: 'rematch', matchId }`. `POST /api/invites/{id}/rematch` (bearer session) accepts it, `GET` the same path
 *   polls; both → `{ status: 'waiting', clockMs?, limitMs? } | { status: 'ready', roomId } | { status: 'gone' }` (POST: 403
 *   `unavailable` when refused). On `ready` the client joins `joinById(roomId, { protocolVersion, matchId: roomId })`
 *   with the session: the rematch room holds the seat by user, as for the members (#93).
 * Rate limited per IP (previews, blocked, open) and per user (create) through the #70 store.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Analytics } from '../analytics/analytics.ts';
import { isSuspended, type GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { users } from '../db/schema.ts';
import { isDeleting } from '../accounts/deleting.ts';
import { aliasLocale, minorAlias } from '../accounts/minor-alias.ts';
import { isMinor } from '../accounts/minor.ts';
import { metrics } from '../metrics.ts';
import { botLevelView, readBody, send } from '../profile.ts';
import { RoomCode } from '@rollisle/protocol';
import type { BotLevel } from '@rollisle/bots';
import { CLIENT_IP_HEADER, isLoopback, LIMITS, type RateLimitStore } from '../rate-limit.ts';
import { FORWARDED_HEADER } from '../deploy/routing.ts';
import { createInvite, INVITE_ID, liveInvite, ROOM_SKIN } from './invites.ts';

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
/**
 * A `call_friend` invite's row lives at most this long; the room itself refuses it past half of the match clock (D19 ✎ З35), which comes
 * much sooner in a timed match.
 */
export const CALL_FRIEND_TTL_MS = 90 * 60 * 1000;
/** A «Реванш разом» invite: the rest of a 60 min match plus its results screen; the room refuses it sooner. */
export const REMATCH_INVITE_TTL_MS = 90 * 60 * 1000;
/** The only skin pack until rooms pick one (#119 decision 6). */

const CreateBody = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.enum(['link', 'code']),
    roomId: z.string().min(1).max(64),
  }),
  z.strictObject({
    kind: z.literal('call_friend'),
    roomId: z.string().min(1).max(64),
    seat: z.int().min(0).max(4),
  }),
  z.strictObject({
    kind: z.literal('rematch'),
    roomId: z.string().min(1).max(64),
  }),
]);

/** What the API needs from a live room of this process. */
export interface InviteRoom {
  /** The room's id (= the match's); scopes a 13–17 host's alias (D431). */
  readonly roomId?: string;
  /** D438: what scopes that alias when it is not the room's id (a rematch keeps the one of the match it follows). */
  readonly aliasScope?: string;
  readonly waitingRoom: {
    readonly code: string;
    readonly hostUserId: string | null;
    readonly taken: number;
    readonly seats: number;
  } | null;
  holdsSeat(userId: string): boolean;
  notifyHostCannotJoin(): void;
  /** #117: the board skin the host gave the room (the default when absent). */
  readonly roomSkin?: string;
  /** #99 «Покликати друга»: may a friend take the bot of this engine seat now (running match, round ≤ 3)? */
  canCallFriend?(seat: number): boolean;
  /** #99: seats taken by people and all seats while some bot seat can still be taken; null otherwise. */
  readonly callFriendTable?: { readonly taken: number; readonly seats: number } | null;
  /** #99 «Реванш разом»: a person of the match, results screen included (may create the invite). */
  isMatchPerson?(userId: string): boolean;
  /** #99 «Реванш разом»: may a friend be invited to this match's rematch now? */
  canInviteToRematch?(): boolean;
  /** #99 «Реванш разом»: the friend accepts; false = refused (no seat, plays here, a block). */
  acceptRematchGuest?(
    guest: {
      readonly userId: string;
      readonly finishedMatches: number | null;
      readonly botLevel: BotLevel | null;
    },
    via?: { readonly inviteId: string; readonly invitedBy: string },
  ): Promise<boolean>;
  /** #99 «Реванш разом»: what the friend waits for; `hidden` = the page asks from the background (З1061). */
  rematchGuestStatus?(
    userId: string,
    hidden?: boolean,
  ): 'waiting' | 'gone' | { readonly roomId: string };
  /** Scenario audit r1 group 4 M8: the match clock and limit for the guest's waiting screen; null = not running. */
  rematchGuestClock?(): { readonly clockMs: number; readonly limitMs: number } | null;
  /** З466: names at the table and, after the match, how long the rematch vote can still run (null = still playing). */
  rematchGuestTable?(): { readonly names: readonly string[]; readonly endsInMs: number | null };
  /** #99 «Реванш разом» preview: seats taken by people and all seats. */
  readonly table?: { readonly taken: number; readonly seats: number } | null;
}

export interface InvitesDeps {
  readonly auth: GameAuth;
  readonly db: Db;
  readonly limits: RateLimitStore | null;
  readonly rooms: {
    byId(roomId: string): InviteRoom | null;
    byCode(code: string): InviteRoom | null;
    /** #99 «Реванш разом»: the rematch room a guest of finished match `matchId` went to, after that room closed. */
    rematchGuestRoom?(matchId: string, userId: string): string | null;
  };
  readonly now?: () => Date;
  /**
   * Network audit r2 N9: a room that is not in this process but in the other server container (a rollout drains the
   * old one while the new one answers the API): the request is answered there. True = answered; absent = no peers.
   * A request a peer relayed here (`x-rollisle-forwarded`, which the proxy strips from clients) was counted against
   * the limits there, so with `relay` set it is not counted again.
   */
  readonly relay?: (
    room: { readonly id: string } | { readonly code: string },
    req: IncomingMessage,
    res: ServerResponse,
    body: string | null,
  ) => Promise<boolean>;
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

/**
 * The nick a preview may show: the alias a 13–17 user has in this room (D191, D431), none for an unknown one. The
 * room's id scopes the alias, so the preview names the host as the room will.
 */
async function previewNick(
  db: Db,
  userId: string | null,
  scope: string,
  now: Date,
): Promise<string | null> {
  if (userId === null) return null;
  const [u] = await db
    .select({ nick: users.nick, minorUntil: users.minorUntil })
    .from(users)
    .where(eq(users.id, userId));
  if (u === undefined) return null;
  return isMinor(u, now) ? minorAlias(userId, scope, aliasLocale(u.nick)).nick : u.nick;
}

async function preview(db: Db, room: InviteRoom | null, scope: string, now: Date) {
  const w = room?.waitingRoom ?? null;
  if (w === null) return null;
  const nick = await previewNick(db, w.hostUserId, scope, now);
  return { nick, skin: room?.roomSkin ?? ROOM_SKIN, taken: w.taken, seats: w.seats };
}

/** #99: the preview of a `call_friend` link: the inviting person's nick and the table while a seat can be taken. */
async function callFriendPreview(
  db: Db,
  room: InviteRoom | null,
  invite: { readonly createdBy: string; readonly seat: number | null; readonly roomId: string },
  now: Date,
) {
  const t = room?.callFriendTable ?? null;
  // The invite's own seat must still be free for a friend, not just any bot seat.
  if (t === null || invite.seat === null || room?.canCallFriend?.(invite.seat) !== true)
    return null;
  const createdBy = invite.createdBy;
  const nick = await previewNick(db, createdBy, room?.aliasScope ?? invite.roomId, now);
  return { nick, skin: room?.roomSkin ?? ROOM_SKIN, taken: t.taken, seats: t.seats };
}

/** #99 «Реванш разом»: the preview while the invite can still be accepted. */
async function rematchPreview(
  db: Db,
  room: InviteRoom | null,
  createdBy: string,
  scope: string,
  now: Date,
) {
  const t = room?.table ?? null;
  if (t === null || room?.canInviteToRematch?.() !== true) return null;
  const nick = await previewNick(db, createdBy, scope, now);
  return { nick, skin: room?.roomSkin ?? ROOM_SKIN, taken: t.taken, seats: t.seats };
}

type GuestStatus =
  | {
      status: 'waiting';
      clockMs?: number;
      limitMs?: number;
      names?: readonly string[];
      /** Only once the match is over. */
      endsInMs?: number;
    }
  | { status: 'ready'; roomId: string }
  | { status: 'gone' };

function guestStatus(
  deps: InvitesDeps,
  matchId: string,
  room: InviteRoom | null,
  userId: string,
  hidden: boolean,
): GuestStatus {
  const s = room?.rematchGuestStatus?.(userId, hidden) ?? null;
  if (s === 'waiting') {
    const clock = room?.rematchGuestClock?.() ?? null;
    const table = room?.rematchGuestTable?.() ?? null;
    return {
      status: 'waiting',
      ...clock,
      ...(table === null || table.names.length === 0 ? {} : { names: table.names }),
      ...(table === null || table.endsInMs === null ? {} : { endsInMs: table.endsInMs }),
    };
  }
  if (s !== null && s !== 'gone') return { status: 'ready', roomId: s.roomId };
  const went = deps.rooms.rematchGuestRoom?.(matchId, userId) ?? null;
  return went === null ? { status: 'gone' } : { status: 'ready', roomId: went };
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
    // Network audit r2 N9: counted once, on the slot the client reached (only where relaying is set up).
    const relayed = deps.relay !== undefined && req.headers[FORWARDED_HEADER] !== undefined;
    const byIp = async (
      what: string,
      limit: { readonly windowMs: number; readonly max: number },
    ): Promise<boolean> =>
      relayed || isLoopback(ip) || (await allowed(deps.limits, `${what}:${ip}`, limit, now));

    const elsewhere = async (
      room: string | { readonly code: string },
      body: string | null = null,
    ): Promise<boolean> =>
      deps.relay !== undefined &&
      (await deps.relay(typeof room === 'string' ? { id: room } : room, req, res, body));

    const roomPreview = /^\/api\/rooms\/([^/]+)\/preview$/.exec(path);
    if (roomPreview !== null && method === 'GET') {
      if (!(await byIp('invite-preview', PREVIEW_LIMIT))) return send(res, 429);
      // A miss counts as a failed code join (#70 `codeMiss`), so this route is no faster a code-guessing oracle.
      const loop = isLoopback(ip) || relayed;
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
      const local = code.success ? deps.rooms.byCode(code.data) : null;
      if (code.success && local === null && (await elsewhere({ code: code.data }))) return;
      const p = code.success
        ? await preview(deps.db, local, local?.roomId ?? code.data, now)
        : null;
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
        const room = invite === null ? null : deps.rooms.byId(invite.roomId);
        if (invite !== null && room === null && (await elsewhere(invite.roomId))) return;
        const p =
          invite === null || invite.kind === 'friend'
            ? null
            : invite.kind === 'call_friend'
              ? await callFriendPreview(deps.db, room, invite, now)
              : invite.kind === 'rematch'
                ? await rematchPreview(
                    deps.db,
                    room,
                    invite.createdBy,
                    room?.aliasScope ?? invite.roomId,
                    now,
                  )
                : await preview(deps.db, room, invite.roomId, now);
        return p === null ? send(res, 404) : send(res, 200, p);
      }
      if (one[2] === 'blocked' && method === 'POST') {
        if (!(await byIp('invite-blocked', BLOCKED_LIMIT))) return send(res, 429);
        const invite = INVITE_ID.test(id) ? await liveInvite(deps.db, id, now) : null;
        if (
          invite !== null &&
          deps.rooms.byId(invite.roomId) === null &&
          (await elsewhere(invite.roomId))
        )
          return;
        // The same answer whatever happened: the invitee's device learns nothing about the room.
        if (
          invite !== null &&
          invite.kind !== 'friend' &&
          (relayed ||
            (await allowed(deps.limits, `invite-blocked:${invite.id}`, BLOCKED_PER_INVITE, now)))
        )
          deps.rooms.byId(invite.roomId)?.notifyHostCannotJoin();
        return send(res, 204);
      }
      return send(res, 404);
    }
    const guest = /^\/api\/invites\/([^/]+)\/rematch$/.exec(path);
    if (guest !== null && (method === 'GET' || method === 'POST')) {
      if (!(await byIp('invite-preview', PREVIEW_LIMIT))) return send(res, 429);
      const user = await sessionUser(deps.auth, req);
      if (user === null) return send(res, 401);
      const id = guest[1] ?? '';
      const invite = INVITE_ID.test(id) ? await liveInvite(deps.db, id, now) : null;
      if (invite === null || invite.kind !== 'rematch') return send(res, 404);
      const room = deps.rooms.byId(invite.roomId);
      if (room === null && (await elsewhere(invite.roomId))) return;
      const hidden = new URLSearchParams((req.url ?? '').split('?')[1]).get('hidden') === '1';
      if (method === 'POST') {
        if (isDeleting(user)) return send(res, 403, { error: 'deleting' });
        // D313: a suspended player takes no seat.
        if (isSuspended(user, now)) return send(res, 403, { error: 'suspended' });
        if (room?.acceptRematchGuest === undefined) {
          const s = guestStatus(deps, invite.roomId, null, user.id, hidden);
          return s.status === 'gone' ? send(res, 403, { error: 'unavailable' }) : send(res, 200, s);
        }
        let ok: boolean;
        try {
          ok = await room.acceptRematchGuest(
            {
              userId: user.id,
              finishedMatches:
                typeof user.finishedMatches === 'number' ? user.finishedMatches : null,
              botLevel: botLevelView(user).effective,
            },
            { inviteId: invite.id, invitedBy: invite.createdBy },
          );
        } catch (e) {
          console.error('rematch guest check failed', (e as Error).message);
          return send(res, 503);
        }
        if (!ok) return send(res, 403, { error: 'unavailable' });
      }
      return send(res, 200, guestStatus(deps, invite.roomId, room, user.id, hidden));
    }
    const open = /^\/api\/invites\/([^/]+)$/.exec(path);
    if (open !== null && method === 'GET') {
      // #99: the invitee after onboarding learns where the link leads; only with a session (no crawler gets it).
      if (!(await byIp('invite-preview', PREVIEW_LIMIT))) return send(res, 429);
      const user = await sessionUser(deps.auth, req);
      if (user === null) return send(res, 401);
      const id = open[1] ?? '';
      const invite = INVITE_ID.test(id) ? await liveInvite(deps.db, id, now) : null;
      const room = invite === null ? null : deps.rooms.byId(invite.roomId);
      if (invite !== null && room === null && (await elsewhere(invite.roomId))) return;
      // #110 friend invites open only through the invitee's inbox.
      if (invite === null || room === null || invite.kind === 'friend') return send(res, 404);
      if (invite.kind === 'call_friend') {
        if (invite.seat === null || room.canCallFriend?.(invite.seat) !== true)
          return send(res, 404);
        return send(res, 200, { kind: 'call_friend', matchId: invite.roomId });
      }
      if (invite.kind === 'rematch') {
        // A friend who accepted already finds the way back while the rematch is pending.
        const accepted = (room.rematchGuestStatus?.(user.id) ?? 'gone') !== 'gone';
        if (room.canInviteToRematch?.() !== true && !accepted) return send(res, 404);
        return send(res, 200, { kind: 'rematch', matchId: invite.roomId });
      }
      const w = room.waitingRoom;
      return w === null ? send(res, 404) : send(res, 200, { kind: invite.kind, code: w.code });
    }
    if (path === '/api/invites' && method === 'POST') {
      const user = await sessionUser(deps.auth, req);
      if (user === null) return send(res, 401);
      if (isDeleting(user)) return send(res, 403, { error: 'deleting' });
      // D313: a suspended player invites nobody.
      if (isSuspended(user, now)) return send(res, 403, { error: 'suspended' });
      if (!relayed && !(await allowed(deps.limits, `invite-create:${user.id}`, CREATE_LIMIT, now)))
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
      if (room === null && (await elsewhere(body.roomId, raw))) return;
      // A rematch invite may also come from the results screen, where nobody holds a seat any more.
      const member =
        room !== null &&
        (body.kind === 'rematch'
          ? room.isMatchPerson?.(user.id) === true
          : room.holdsSeat(user.id));
      if (room === null || !member) return send(res, 403, { error: 'notMember' });
      if (body.kind === 'call_friend') {
        if (room.canCallFriend?.(body.seat) !== true)
          return send(res, 409, { error: 'notCallable' });
        const id = await createInvite(deps.db, {
          kind: 'call_friend',
          roomId: body.roomId,
          matchId: body.roomId,
          seat: body.seat,
          createdBy: user.id,
          expiresAt: new Date(now.getTime() + CALL_FRIEND_TTL_MS),
        });
        return send(res, 200, { id, path: `/c/${id}` });
      }
      if (body.kind === 'rematch') {
        if (room.canInviteToRematch?.() !== true) return send(res, 409, { error: 'notInvitable' });
        const id = await createInvite(deps.db, {
          kind: 'rematch',
          roomId: body.roomId,
          matchId: body.roomId,
          createdBy: user.id,
          expiresAt: new Date(now.getTime() + REMATCH_INVITE_TTL_MS),
        });
        return send(res, 200, { id, path: `/c/${id}` });
      }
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
