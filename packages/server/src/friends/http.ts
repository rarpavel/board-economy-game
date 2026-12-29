/**
 * Friends API (#110 decisions 3–6, 8), all on the bearer session; guests too (decision 1):
 * - `GET  /api/friends` → `{ code, tag, friends, incoming }`
 * - `POST /api/friends/requests` `{ source: 'after_game', toUserId, matchId }` | `{ source: 'code' | 'link', code }`
 *   → `{ ok: 'sent' | 'accepted' }` or 409 `{ refused }` (a block answers like an unknown code)
 * - `POST /api/friends/requests/{id}/accept|decline`, `DELETE /api/friends/{userId}`
 * - `GET  /api/friends/recent` → `{ players }` (last 10 matches; `userId` there is a seat reference, D771)
 * - `GET  /api/friends/company` → `{ company: { seats, friends: [{ userId, nick }] } | null, invite }` (З730, company.ts);
 *   `invite` is an open room invite to the caller from one of that company, to answer with `…/accept`, or null
 * - `POST /api/blocks` `{ userId }`, `DELETE /api/blocks` `{ userId }` (lifts the caller's own block), `POST /api/reports` `{ userId, kind, matchId? }`
 * - `GET|PUT /api/profile/show-online` → `{ show }` (Settings «Показувати, що я в мережі»; 13–17 always false)
 * - #110 decision 7: `POST /api/friends/{userId}/invite` `{ roomId }` (the caller sits in that waiting room) →
 *   `{ id }`; 403 `notMember`, 409 `{ refused: 'notFriends' | 'inMatch' | 'notWaiting' }`. `GET /api/inbox` →
 *   `{ requests, invites: [{ id, fromUserId, nick, tag, code, expiresAt }] }` (the client polls every 10 s while visible, group 4 M3).
 *   `POST /api/inbox/invites/{id}/accept` → `{ code }` (join by that code), `…/dismiss` → 200; 404 when gone.
 * - D1050: a 13–17 sender in `incoming` and `requests` has an alias for `nick` and `tag` until the request is accepted.
 * - Safety audit r1 C2 (D310): `GET /api/friends` also carries `requestsFrom: 'all' | 'played' | 'off'`;
 *   `PUT /api/friends/requests-from` `{ requestsFrom }` sets it; `POST /api/friends/code` → `{ code }` draws a new
 *   friend code (the old one stops working), 5 a day. A refused request may answer 409 `{ refused: 'closed' }`.
 * - Scenario audit r2 group 4 H-1: `GET /api/friends/code/{code}` → `{ own: true }` | `{ own: false, nick, tag }`
 *   (nick and tag null unless anyone may send to the owner and the owner is 18+), 404 for an unknown code or a block.
 * - D771: `players` of a match and `recent` name others by a seat reference (seat-ref.ts), which the after-game request,
 *   blocks and reports take like an id. `GET /api/friends?match=` adds `refs: [{ userId, ref }]` for the friends, senders
 *   of open requests and blocked players seated in that match of the caller's.
 * - З930: a friend row of `GET /api/friends` has `watch` (a match id) while the caller may watch that friend's match.
 * Each call counts as activity for the status. Code requests and lookups: 10 a minute per user together (#70 store).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Analytics } from '../analytics/analytics.ts';
import { isSuspended, type GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { friendRequests, users } from '../db/schema.ts';
import { FORWARDED_HEADER } from '../deploy/routing.ts';
import { readBody, send } from '../profile.ts';
import { metrics } from '../metrics.ts';
import type { RateLimitStore } from '../rate-limit.ts';
import { isDeleting } from '../accounts/deleting.ts';
import { isMinor, minorPolicy } from '../accounts/minor.ts';
import {
  block,
  changeCode,
  codeOf,
  REQUESTS_FROM,
  requestsFromOf,
  decide,
  friendsOf,
  incomingOf,
  openRequestAliasScope,
  ownerOfCode,
  blockedOf,
  recentPlayersView,
  removeFriend,
  report,
  sendRequest,
  touch,
  unblock,
} from './friends.ts';
import { companyOf } from './company.ts';
import { refFitsMatch, seatRefsOf, userOfRef, type SeatedUser } from './seat-ref.ts';
import { answerInvite, inviteFriend, invitesTo, type InboxInvite } from './room-invites.ts';
import { INVITE_ID } from '../invites/invites.ts';
import type { PushPayload } from '../push/push.ts';

export const FRIENDS_PATH = /^\/api\/friends(?:\/.*)?$/;
export const BLOCKS_PATH = '/api/blocks';
export const REPORTS_PATH = '/api/reports';
export const SHOW_ONLINE_PATH = '/api/profile/show-online';
export const INBOX_PATH = /^\/api\/inbox(?:\/invites\/[^/]+\/(?:accept|dismiss))?$/;

/** #110 decision 7: room invites a user may send a minute. */
export const FRIEND_INVITES = { windowMs: 60_000, max: 20 } as const;

/** Spec 110 decision 3: code lookups per user per minute. */
export const CODE_LOOKUPS = { windowMs: 60_000, max: 10 } as const;

/** D310: new friend codes a user may draw a day. */
export const CODE_CHANGES = { windowMs: 24 * 60 * 60_000, max: 5 } as const;

/** Reports and blocks per user: far above what a person sends, low enough to keep a script from filling the tables. */
export const SAFETY_ACTIONS = { windowMs: 60 * 60_000, max: 30 } as const;

const Id = z.string().min(1).max(64);
const FriendSource = z.enum(['after_game', 'code', 'link']);
const Uuid = z.uuid();
const RequestBody = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('after_game'), toUserId: Id, matchId: Uuid }),
  z.strictObject({ source: z.enum(['code', 'link']), code: z.string().min(1).max(16) }),
]);
const UserBody = z.strictObject({ userId: Id });
/**
 * Safety audit r1 H3 (D314): in a waiting room the client knows a member only by seat, so a block or a report may
 * name the room and the seat; the server finds the user, and only for a member of that room.
 */
const RoomSeat = { roomId: z.string().min(1).max(64), slot: z.number().int().min(0).max(7) };
const BlockBody = z.union([UserBody, z.strictObject(RoomSeat)]);
const ReportKind = z.enum(['nick', 'request', 'invite', 'behavior', 'other']);
const ReportBody = z.union([
  z.strictObject({ userId: Id, kind: ReportKind, matchId: Uuid.optional() }),
  z.strictObject({ ...RoomSeat, kind: ReportKind }),
]);
const ShowBody = z.strictObject({ show: z.boolean() });
const RequestsFromBody = z.strictObject({ requestsFrom: z.enum(REQUESTS_FROM) });
const InviteBody = z.strictObject({ roomId: z.string().min(1).max(64) });

async function userOf(auth: GameAuth, req: IncomingMessage) {
  const headers = new Headers();
  if (req.headers.authorization !== undefined)
    headers.set('authorization', req.headers.authorization);
  const session = await auth.api.getSession({ headers });
  return session?.user ?? null;
}

async function json<T>(req: IncomingMessage, schema: z.ZodType<T>): Promise<T | null> {
  return parse(await readBody(req, 1024), schema);
}

function parse<T>(raw: string | null, schema: z.ZodType<T>): T | null {
  if (raw === null) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** `touch` for the reads the hub makes: the answer does not wait for the write (a disk flush), and a failure is logged. */
function seenNow(db: Db, userId: string, now: Date): void {
  touch(db, userId, now).catch((e: unknown) =>
    console.error('last seen write failed', (e as Error).message),
  );
}

/** The caller's own part of the friends list; the code and the tag are drawn on the first look (`codeOf`). */
async function ownOf(db: Db, userId: string, now: Date) {
  const [u] = await db
    .select({
      code: users.friendCode,
      tag: users.tag,
      friendRequestsFrom: users.friendRequestsFrom,
      minorUntil: users.minorUntil,
    })
    .from(users)
    .where(eq(users.id, userId));
  const { code, tag } =
    u !== undefined && u.code !== null && u.tag !== null
      ? { code: u.code, tag: u.tag }
      : await codeOf(db, userId);
  return { code, tag, requestsFrom: requestsFromOf(u ?? {}, now) };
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
  /** #110 decision 7: live rooms of this process, for room invites (none = invites answer 403). */
  readonly rooms?: {
    byId(roomId: string): {
      readonly waitingRoom: { readonly code: string } | null;
      holdsSeat(userId: string): boolean;
      /** D314: the user in a seat of this room, for a block or a report from its waiting room. */
      userOfSlot?(slot: number): string | null;
      /** D771: the people at the seats of the running match, for seat references. */
      seatedUsers?(): readonly SeatedUser[];
      /** D431, D638: what scopes the 13–17 aliases of this room; a block from it keeps that name. */
      readonly aliasScope?: string;
    } | null;
  };
  /** З930: which of these friends play a match the caller may watch right now, with its id. */
  readonly watched?: (
    viewer: string,
    friends: readonly string[],
  ) => Promise<ReadonlyMap<string, string>>;
  /** З930: the caller changed friends, blocks or the visible status: who watches whom is checked again. */
  readonly changed?: (userId: string) => void;
  /**
   * Network audit r3 M3: a room that lives in the other server container (a rollout drains the old slot while the
   * new one answers the API): the request is answered there. True = answered; absent = no peers. A request a peer
   * relayed here was counted against the limits there, so with `relay` set it is not counted again.
   */
  readonly relay?: (
    room: { readonly id: string },
    req: IncomingMessage,
    res: ServerResponse,
    body: string | null,
  ) => Promise<boolean>;
  /** Network audit r3 M3: codes of invited-to waiting rooms in the other server container, by room id. */
  readonly peerCodes?: (userId: string, now: Date) => Promise<ReadonlyMap<string, string>>;
  /** #120: a push to the invited friend (fire and forget; the policy may drop it). */
  readonly push?: (userId: string, payload: PushPayload) => void;
}

/** D314: the user in `slot` of a room `me` sits in; null when `me` is not a member or the seat is empty. */
function userInRoom(
  deps: FriendsDeps,
  me: string,
  at: { readonly roomId: string; readonly slot: number },
): string | null {
  const room = deps.rooms?.byId(at.roomId) ?? null;
  if (room === null || !room.holdsSeat(me)) return null;
  return room.userOfSlot?.(at.slot) ?? null;
}

/**
 * Network audit r3 M3: invited-to waiting rooms in the other server container (none without peers). A failed lookup
 * is logged and reads as none, as before.
 */
async function peerCodesOf(
  deps: FriendsDeps,
  me: string,
  now: Date,
): Promise<ReadonlyMap<string, string>> {
  if (deps.peerCodes === undefined) return new Map();
  try {
    return await deps.peerCodes(me, now);
  } catch (e) {
    console.error('invite codes on other slots failed', (e as Error).message);
    return new Map();
  }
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
    // Only what was written, and not the settings of requests and codes: nobody watches by those.
    if (
      req.method !== 'GET' &&
      !/\/(requests-from|code)$/.test((req.url ?? '').split('?')[0] ?? '')
    )
      res.once('finish', () => {
        if (res.statusCode < 300) deps.changed?.(me);
      });
    const live = (matchId: string) => deps.rooms?.byId(matchId)?.seatedUsers?.() ?? null;
    // Network audit r3 M3: counted once, on the slot the client reached (only where relaying is set up).
    const relayed = deps.relay !== undefined && req.headers[FORWARDED_HEADER] !== undefined;
    /** The room is not in this process: answered by the peer that holds it, if any. */
    const relayRoom = async (roomId: string, raw: string | null): Promise<boolean> =>
      deps.relay !== undefined &&
      deps.rooms?.byId(roomId) == null &&
      (await deps.relay({ id: roomId }, req, res, raw));
    /** Room invites to the caller whose room still waits, here or in the other server container. */
    const openInvites = async (): Promise<InboxInvite[]> => {
      let missed = false;
      const local = (roomId: string): string | null => {
        const room = deps.rooms?.byId(roomId) ?? null;
        if (room === null) missed = true;
        return room?.waitingRoom?.code ?? null;
      };
      const listed = await invitesTo(db, me, now, local);
      // Network audit r3 M3: asked again only when an invite's room is not in this process (a rollout).
      if (!missed || deps.peerCodes === undefined) return listed;
      const peer = await peerCodesOf(deps, me, now);
      return peer.size === 0
        ? listed
        : invitesTo(db, me, now, (id) => local(id) ?? peer.get(id) ?? null);
    };
    const path = (req.url ?? '').split('?')[0] ?? '';
    const method = req.method ?? 'GET';

    if (path === '/api/friends' && method === 'GET') {
      // З870: independent reads go together; one after another they waited for the database seven times.
      seenNow(db, me, now);
      const [own, friends, incoming, blocked] = await Promise.all([
        ownOf(db, me, now),
        friendsOf(db, me, now, deps.connected),
        incomingOf(db, me, now),
        blockedOf(db, me, now),
      ]);
      const playing = friends.filter((f) => f.status.kind === 'inMatch').map((f) => f.userId);
      const watched = playing.length === 0 ? undefined : await deps.watched?.(me, playing);
      // Clarity audit r3 M13 (D443): `?room=` names the friends already seated in a room the caller sits in, so
      // «Покликати друга» does not offer them; any other room answers nothing extra.
      const query = new URLSearchParams((req.url ?? '').split('?')[1] ?? '');
      const roomId = query.get('room');
      const room = roomId === null ? null : (deps.rooms?.byId(roomId) ?? null);
      const seated =
        room !== null && room.holdsSeat(me)
          ? friends.filter((f) => room.holdsSeat(f.userId)).map((f) => f.userId)
          : undefined;
      const matchId = query.get('match');
      const known = [...friends, ...blocked].map((p) => p.userId);
      const refs =
        matchId === null
          ? undefined
          : await seatRefsOf(
              db,
              live,
              me,
              matchId,
              new Set([...known, ...incoming.map((r) => r.fromUserId)]),
            );
      return send(res, 200, {
        code: own.code,
        tag: own.tag,
        requestsFrom: own.requestsFrom,
        friends: friends.map((f) => {
          const watch = watched?.get(f.userId);
          return watch === undefined ? f : { ...f, watch };
        }),
        incoming,
        blocked,
        ...(seated === undefined ? {} : { seated }),
        ...(refs === undefined ? {} : { refs }),
      });
    }
    if (path === '/api/inbox' && method === 'GET') {
      seenNow(db, me, now);
      const [requests, invites] = await Promise.all([incomingOf(db, me, now), openInvites()]);
      return send(res, 200, { requests, invites });
    }
    await touch(db, me, now);
    if (path === '/api/friends/requests-from' && method === 'PUT') {
      const body = await json(req, RequestsFromBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      await db.update(users).set({ friendRequestsFrom: body.requestsFrom }).where(eq(users.id, me));
      return send(res, 200, { requestsFrom: body.requestsFrom });
    }
    if (path === '/api/friends/code' && method === 'POST') {
      if (deps.limits !== null) {
        const hit = await deps.limits.hit(
          `friend-code-change:${me}`,
          CODE_CHANGES.windowMs,
          CODE_CHANGES.max,
          now.getTime(),
        );
        if (!hit.allowed) {
          metrics.rateLimited.inc('friendCodeChange');
          return send(res, 429);
        }
      }
      return send(res, 200, { code: await changeCode(db, me) });
    }
    const lookup = /^\/api\/friends\/code\/([0-9A-Za-z]{1,16})$/.exec(path);
    if (lookup !== null && method === 'GET') {
      if (deps.limits !== null) {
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
      const owner = await ownerOfCode(db, me, lookup[1] ?? '', now);
      return owner === null ? send(res, 404) : send(res, 200, owner);
    }
    if (path === '/api/friends/recent' && method === 'GET') {
      return send(res, 200, { players: await recentPlayersView(db, me, now) });
    }
    if (path === '/api/friends/company' && method === 'GET') {
      const company = await companyOf(db, user, now);
      const ids = new Set(company?.friends.map((f) => f.userId));
      // Two of one company tap at once: the second joins the first one's room instead of opening another.
      const invite =
        company === null ? undefined : (await openInvites()).find((i) => ids.has(i.fromUserId));
      return send(res, 200, { company, invite: invite?.id ?? null });
    }
    if (path === '/api/friends/requests' && method === 'POST') {
      // D313: a suspended account sends no requests (accepting, declining, blocking and reporting stay open).
      if (isSuspended(user, now)) return send(res, 403, { error: 'suspended' });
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
      let input = body;
      if (body.source === 'after_game') {
        const toUserId = refFitsMatch(body.toUserId, body.matchId)
          ? await userOfRef(db, live, me, body.toUserId)
          : null;
        if (toUserId === null) return send(res, 409, { refused: 'notShared' });
        input = { ...body, toUserId };
      }
      const result = await sendRequest(db, me, input, now);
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
    const invite = /^\/api\/friends\/([^/]{1,64})\/invite$/.exec(path);
    if (invite !== null && method === 'POST') {
      if (isSuspended(user, now)) return send(res, 403, { error: 'suspended' });
      let other: string;
      try {
        other = decodeURIComponent(invite[1] ?? '');
      } catch {
        return send(res, 400, { error: 'invalid' });
      }
      const raw = await readBody(req, 1024);
      const body = parse(raw, InviteBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      if (deps.limits !== null && !relayed) {
        const hit = await deps.limits.hit(
          `friend-invite:${me}`,
          FRIEND_INVITES.windowMs,
          FRIEND_INVITES.max,
          now.getTime(),
        );
        if (!hit.allowed) {
          metrics.rateLimited.inc('friendInvite');
          return send(res, 429);
        }
      }
      if (await relayRoom(body.roomId, raw)) return;
      const room = deps.rooms?.byId(body.roomId) ?? null;
      if (room === null || !room.holdsSeat(me)) return send(res, 403, { error: 'notMember' });
      const w = room.waitingRoom;
      if (w === null) return send(res, 409, { refused: 'notWaiting' });
      const result = await inviteFriend(db, me, other, body.roomId, now);
      if ('refused' in result) return send(res, 409, result);
      if (result.created) {
        try {
          deps.push?.(other, {
            kind: 'friendInvite',
            // D191: a 13–17 inviter's nick stays off the friend's lock screen.
            nick: isMinor(user, now) ? null : user.nick,
            url: `/r/${w.code}`,
          });
        } catch (e) {
          console.error('friend invite push failed', (e as Error).message);
        }
      }
      return send(res, 200, { id: result.id });
    }
    const answer = /^\/api\/inbox\/invites\/([^/]+)\/(accept|dismiss)$/.exec(path);
    if (answer !== null && method === 'POST') {
      const id = answer[1] ?? '';
      if (!INVITE_ID.test(id)) return send(res, 404);
      const used = await answerInvite(db, me, id, now);
      if (used === null) return send(res, 404);
      if (answer[2] === 'dismiss') return send(res, 200);
      const code =
        deps.rooms?.byId(used.roomId)?.waitingRoom?.code ??
        (await peerCodesOf(deps, me, now)).get(used.roomId) ??
        null;
      return code === null ? send(res, 404) : send(res, 200, { code });
    }
    const friend = /^\/api\/friends\/([^/]{1,64})$/.exec(path);
    if (friend !== null && method === 'DELETE') {
      let other: string;
      try {
        other = decodeURIComponent(friend[1] ?? '');
      } catch {
        return send(res, 400, { error: 'invalid' });
      }
      await removeFriend(db, me, other, now);
      return send(res, 200);
    }
    if (
      (path === BLOCKS_PATH || path === REPORTS_PATH) &&
      (method === 'POST' || method === 'DELETE') &&
      deps.limits !== null &&
      !relayed
    ) {
      const hit = await deps.limits.hit(
        `safety:${me}`,
        SAFETY_ACTIONS.windowMs,
        SAFETY_ACTIONS.max,
        now.getTime(),
      );
      if (!hit.allowed) {
        metrics.rateLimited.inc('safety');
        return send(res, 429);
      }
    }
    if (path === BLOCKS_PATH && method === 'POST') {
      const raw = await readBody(req, 1024);
      const body = parse(raw, BlockBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      if ('roomId' in body && (await relayRoom(body.roomId, raw))) return;
      const other =
        'userId' in body ? await userOfRef(db, live, me, body.userId) : userInRoom(deps, me, body);
      if (other === me) return send(res, 400, { error: 'invalid' });
      if (other === null) return send(res, 404);
      const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, other));
      if (target === undefined) return send(res, 404);
      // The API has no source yet, so every block counts as `nick` (request/invite blocks come with their UI).
      // D638: a block from a waiting room keeps the room's alias; one by user id takes the latest shared match's.
      // D1050: one by the plain id may come from an open request's row, which has a scope of its own.
      const scope =
        'roomId' in body
          ? (deps.rooms?.byId(body.roomId)?.aliasScope ?? null)
          : body.userId === other
            ? await openRequestAliasScope(db, me, other, now)
            : null;
      if (await block(db, me, other, now, scope))
        void deps.analytics?.track(me, 'block', { target: 'nick' }, now);
      return send(res, 200);
    }
    if (path === BLOCKS_PATH && method === 'DELETE') {
      const body = await json(req, UserBody);
      const other = body === null ? null : await userOfRef(db, live, me, body.userId);
      if (body === null || other === me) return send(res, 400, { error: 'invalid' });
      if (other !== null) await unblock(db, me, other);
      // The same answer whether a row went: nothing is learned about blocks from the other side.
      return send(res, 200);
    }
    if (path === REPORTS_PATH && method === 'POST') {
      const raw = await readBody(req, 1024);
      const body = parse(raw, ReportBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      if ('roomId' in body && (await relayRoom(body.roomId, raw))) return;
      const other =
        'userId' in body ? await userOfRef(db, live, me, body.userId) : userInRoom(deps, me, body);
      if (other === null) return send(res, 404);
      const matchId = 'matchId' in body ? (body.matchId ?? null) : null;
      const ok = await report(db, me, other, body.kind, matchId, now);
      // #100 events name the three first kinds; the D314 reasons are not tracked (no protocol change for them).
      if (ok && (body.kind === 'nick' || body.kind === 'request' || body.kind === 'invite'))
        void deps.analytics?.track(me, 'report', { target: body.kind }, now);
      return send(res, ok ? 200 : 404);
    }
    if (path === SHOW_ONLINE_PATH && method === 'GET') {
      // D191, spec 121 decision 5: a 13–17 player's status is off whatever the column says.
      const off = minorPolicy(user, now).onlineStatus === 'off-locked';
      return send(res, 200, { show: !off && user.showOnline === true });
    }
    if (path === SHOW_ONLINE_PATH && method === 'PUT') {
      const body = await json(req, ShowBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      // D191, spec 121 decision 5: a 13–17 player's status stays off.
      if (body.show && minorPolicy(user, now).onlineStatus === 'off-locked')
        return send(res, 409, { error: 'minor' });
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
