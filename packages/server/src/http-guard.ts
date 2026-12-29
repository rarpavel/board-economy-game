/**
 * HTTP-side limits of the game server (#70, docs/specs/70-rate-limits.md): the trusted client IP on every request and
 * upgrade, open WebSockets per IP, and the matchmaking limits (join by code, code guessing, room creation per IP,
 * spectator joins). Matchmaking routes are Colyseus router endpoints that run before any express middleware, so the
 * limits wrap `matchMaker.controller.invokeMethod`, the one call every matchmaking request goes through, and answer
 * 429; the per-user creation limit needs the session and lives in `MatchRoom.onAuth`.
 */
import { metrics, type RateLimitedWhat } from './metrics.ts';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { matchMaker, ServerError } from '@colyseus/core';
import {
  CreateChallengeOptions,
  JoinByCodeOptions,
  JoinOptions,
  SpectateOptions,
} from '@rollisle/protocol';
import {
  CLIENT_IP_HEADER,
  clientIp,
  INVITE_JOIN_LIMIT,
  isLoopback,
  CHALLENGE_LIMIT,
  LIMITS,
  MAX_SOCKETS_PER_IP,
  REJOIN_LIMIT,
  type IpPolicy,
  type RateLimitStore,
} from './rate-limit.ts';

/**
 * A code join that found no room: Colyseus ErrorCode.MATCHMAKE_INVALID_CRITERIA (no waiting room with this code), or
 * the room's own 404 (`MatchRoom.onJoin`: the room with this code already started).
 */
const NO_ROOM_CODES: readonly unknown[] = [521, 404];

/** A code join for a room of this process that has gone lately (expired or emptied): «Цієї кімнати вже немає». */
export function roomGone(): ServerError {
  return new ServerError(410, 'room gone');
}

/**
 * A code join to a waiting room whose match has already started (the client says «Партія вже йде»). Scenario audit
 * r3 g1 M-4: with no bot seat a friend can call them into now, the way left is the rematch.
 */
export function matchStarted(callable = true): ServerError {
  return new ServerError(409, callable ? 'match started' : 'match started, rematch only');
}

/**
 * Backlog C15, D08 (spec §25 З459): the message of a rejoin's «no such room» (Colyseus 522, kept so older clients read
 * it as before) when the match has ended for good: the client stops asking at once instead of after 15 s.
 */
export const MATCH_ENDED_MESSAGE = 'match ended';
/**
 * Lobby crash (spec §25 З512): the same 522 for a waiting room lost with a server crash (waiting rooms are not
 * restored): the client says the room closed at once instead of after 15 s, and not «за 30 хв партію так і не почали».
 */
export const LOBBY_LOST_MESSAGE = 'lobby lost';
const INVALID_ROOM_ID = 522;

/** A 429 matchmaking answer; the body names the wait in seconds. */
export function tooManyRequests(retryAfterMs: number, what: RateLimitedWhat): ServerError {
  metrics.rateLimited.inc(what);
  return new ServerError(429, `rate limited, retry after ${Math.ceil(retryAfterMs / 1000)} s`);
}

/**
 * Every request and upgrade gets the trusted client IP in `CLIENT_IP_HEADER` (any client value is replaced), and an
 * upgrade beyond `MAX_SOCKETS_PER_IP` open sockets of one IP is refused with 429. Wraps `emit`, so it runs before any
 * listener Colyseus or Better Auth added, whatever their order.
 */
export function guardHttpServer(server: HttpServer, policy: IpPolicy): void {
  const open = new Map<string, number>();
  const emit = server.emit.bind(server) as (event: string, ...args: unknown[]) => boolean;
  server.emit = ((event: string, ...args: unknown[]): boolean => {
    if (event === 'request' || event === 'upgrade') {
      const req = args[0] as IncomingMessage;
      const ip = clientIp(req.headers, req.socket.remoteAddress, policy);
      req.headers[CLIENT_IP_HEADER] = ip;
      if (event === 'upgrade' && !isLoopback(ip)) {
        const socket = args[1] as Duplex;
        const n = open.get(ip) ?? 0;
        if (n >= MAX_SOCKETS_PER_IP) {
          metrics.rateLimited.inc('sockets');
          socket.end(
            'HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
          );
          return true;
        }
        open.set(ip, n + 1);
        socket.once('close', () => {
          const left = (open.get(ip) ?? 1) - 1;
          if (left <= 0) open.delete(ip);
          else open.set(ip, left);
        });
      }
    }
    return emit(event, ...args);
  }) as HttpServer['emit'];
}

type Invoke = typeof matchMaker.controller.invokeMethod;

/**
 * Matchmaking requests the client never makes are refused before Colyseus picks a room: `join` only with a room code
 * (without one its filter matches any room), no `joinOrCreate`, and `joinById` only with join or spectate options
 * that name the same match as the path. The room checks the rest (`MatchRoom.onAuth`, `onJoin`).
 */
function refuseUnknownShape(method: string, roomName: string, clientOptions: unknown): void {
  if (method === 'joinOrCreate') throw new ServerError(400, 'invalid join options');
  if (method === 'join' && !JoinByCodeOptions.safeParse(clientOptions).success)
    throw new ServerError(400, 'invalid join options');
  if (method === 'joinById') {
    const join = JoinOptions.safeParse(clientOptions);
    const watch = SpectateOptions.safeParse(clientOptions);
    const matchId = join.success ? join.data.matchId : watch.success ? watch.data.matchId : null;
    if (matchId !== roomName) throw new ServerError(400, 'invalid join options');
  }
}

/**
 * Matchmaking limits by the trusted client IP (spec 70 decision 3): code joins and failed code joins (code guessing),
 * room creation, spectator joins. A storage error lets the request through (logged): the limits protect, they must
 * not take the game down with the database.
 */
let uninstall: (() => void) | null = null;

export function guardMatchmaking(
  store: RateLimitStore | null,
  now: () => number = Date.now,
  startedWithCode: (code: string) => boolean | Promise<boolean> = () => false,
  recentCode: (code: string) => boolean = () => false,
  callFriendOpen: (code: string) => boolean = () => true,
  /** Backlog C15, D08 (З459): the match of a rejoin that found no room has ended for good. */
  matchEnded: (matchId: string) => Promise<boolean> = () => Promise.resolve(false),
  /** Lobby crash (З512): the waiting room of a rejoin that found no room was lost with a server crash. */
  lobbyLost: (matchId: string) => Promise<boolean> = () => Promise.resolve(false),
  /** З880: this process holds as many matches as it can. */
  full: () => boolean = () => false,
): () => void {
  // One guard per process: a second server (tests) replaces the first one's.
  uninstall?.();
  const controller = matchMaker.controller;
  const bound: Invoke = controller.invokeMethod.bind(controller);
  // A code join that finds no waiting room, for a code whose match has started here: «Партія вже йде», not «Код
  // невірний» (ux-spec-v2 §6.2). It is not counted as a missed guess: the code was real.
  const original: Invoke = async (method, roomName, clientOptions, authContext) => {
    try {
      return await bound(method, roomName, clientOptions, authContext);
    } catch (e) {
      if (method === 'join' && NO_ROOM_CODES.includes((e as { code?: unknown }).code)) {
        const byCode = JoinByCodeOptions.safeParse(clientOptions);
        if (
          byCode.success &&
          (await Promise.resolve(startedWithCode(byCode.data.code)).catch(() => false))
        )
          throw matchStarted(callFriendOpen(byCode.data.code));
        // Scenario audit r1 H-3, H-4: a code of a room that ended here lately is a gone room, not a guess.
        if (byCode.success && recentCode(byCode.data.code)) throw roomGone();
      }
      // З459, З512: only a room that is not here at all (a locked live room answers 522 too).
      const missing =
        method === 'joinById' &&
        (e as { code?: unknown }).code === INVALID_ROOM_ID &&
        matchMaker.getLocalRoomById(roomName) === undefined;
      if (missing && (await matchEnded(roomName).catch(() => false)))
        throw new ServerError(INVALID_ROOM_ID, MATCH_ENDED_MESSAGE);
      if (missing && (await lobbyLost(roomName).catch(() => false)))
        throw new ServerError(INVALID_ROOM_ID, LOBBY_LOST_MESSAGE);
      throw e;
    }
  };
  const check = async (
    key: string,
    what: RateLimitedWhat,
    limit: { windowMs: number; max: number },
  ): Promise<void> => {
    if (store === null) return;
    let r: Awaited<ReturnType<RateLimitStore['hit']>>;
    try {
      r = await store.hit(key, limit.windowMs, limit.max, now());
    } catch (e) {
      console.error('rate limit store failed', (e as Error).message);
      return;
    }
    if (!r.allowed) throw tooManyRequests(r.retryAfterMs, what);
  };
  controller.invokeMethod = async (method, roomName, clientOptions = {}, authContext) => {
    // З880: only a new room, and before anything is used up (the creation limits, the account's «Перша гра»). Joins by
    // code and seats that come back pass; a rematch is made by the server itself and never comes here.
    if (method === 'create' && full()) {
      metrics.matchesRefused.inc();
      throw new ServerError(503, 'server full');
    }
    const ip = authContext?.headers.get(CLIENT_IP_HEADER) ?? 'unknown';
    if (store === null || isLoopback(ip)) {
      refuseUnknownShape(method, roomName, clientOptions);
      return original(method, roomName, clientOptions, authContext);
    }
    if (method === 'create' || method === 'joinOrCreate') {
      // З950: a challenge is started again and again; it has a window of its own.
      if (CreateChallengeOptions.safeParse(clientOptions).success)
        await check(`createChallenge:${ip}`, 'create', CHALLENGE_LIMIT);
      else await check(`create:${ip}`, 'create', LIMITS.createIp);
    } else if (method === 'joinById' && SpectateOptions.safeParse(clientOptions).success) {
      await check(`spectate:${ip}`, 'spectate', LIMITS.spectate);
    } else if (method === 'joinById') {
      await check(`rejoin:${ip}`, 'rejoin', REJOIN_LIMIT);
      const join = JoinOptions.safeParse(clientOptions);
      if (join.success && join.data.invite !== undefined)
        await check(`inviteJoin:${ip}`, 'invite', INVITE_JOIN_LIMIT);
    }
    refuseUnknownShape(method, roomName, clientOptions);
    // Past the shape check a `join` is a code join.
    if (method !== 'join') return original(method, roomName, clientOptions, authContext);
    // Code guessing: refused once the misses of this window are spent, before counting the attempt.
    try {
      const misses = await store.peek(
        `codeMiss:${ip}`,
        LIMITS.codeMiss.windowMs,
        LIMITS.codeMiss.max,
        now(),
      );
      if (!misses.allowed) throw tooManyRequests(misses.retryAfterMs, 'codeMiss');
    } catch (e) {
      if (e instanceof ServerError) throw e;
      console.error('rate limit store failed', (e as Error).message);
    }
    await check(`codeJoin:${ip}`, 'codeJoin', LIMITS.codeJoin);
    try {
      return await original(method, roomName, clientOptions, authContext);
    } catch (e) {
      const code = (e as { code?: unknown }).code;
      if (NO_ROOM_CODES.includes(code)) {
        await store
          .hit(`codeMiss:${ip}`, LIMITS.codeMiss.windowMs, LIMITS.codeMiss.max, now())
          .catch((err: unknown) =>
            console.error('rate limit store failed', (err as Error).message),
          );
      }
      throw e;
    }
  };
  const restore = (): void => {
    controller.invokeMethod = original;
    if (uninstall === restore) uninstall = null;
  };
  uninstall = restore;
  return restore;
}
