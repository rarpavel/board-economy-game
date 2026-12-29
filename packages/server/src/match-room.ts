/**
 * The match room (spec v9 §12 «Кімната», D86, D87, D122; ADR 0006). Before the start it is a waiting room found by a
 * 6-character code; the host can kick and start; free seats go to bots. After the start the room runs one match;
 * clients receive only their projection of the state (engine-draft §7).
 *
 * The room syncs no Colyseus schema state: the whole match is server-side and each client gets messages built for
 * its viewer, so hidden state never reaches a socket (spec §16, D84).
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  CloseCode,
  matchMaker,
  Room,
  ServerError,
  type Client,
  type Deferred,
  type Delayed,
} from '@colyseus/core';
import type { DomainEvent, MatchState, SeatId, Viewer } from '@rollisle/engine';
import {
  MAX_LIMIT_MIN,
  ACTION_MESSAGE,
  ActionEnvelope,
  ClientActionId,
  CreateChallengeOptions,
  CreateMatchOptions,
  HOST_MESSAGE,
  HostCommand,
  JoinByCodeOptions,
  Appearance,
  JoinOptions,
  KICKED_CLOSE_CODE,
  PAYING_RELEASED_CLOSE_CODE,
  MAX_FRAME_BYTES,
  MAX_ROOM_SEATS,
  MIN_ROOM_SEATS,
  MOVED_CLOSE_CODE,
  MAX_SPECTATORS,
  PROTOCOL_VERSION,
  REACT_MESSAGE,
  REACTION_INTERVAL_MS,
  ReactCommand,
  REMATCH_MESSAGE,
  MAX_PLAYER_NICK,
  RematchCommand,
  REPLACED_CLOSE_CODE,
  ROOM_EXPIRED_CLOSE_CODE,
  SEAT_MESSAGE,
  SeatCommand,
  SERVER_MOVING_CLOSE_CODE,
  SpectateOptions,
  WATCH_ENDED_CLOSE_CODE,
  type HintMessage,
  type RejectionCode,
  type LeagueSkipWhy,
  RoomSkinId,
} from '@rollisle/protocol';
import { seatUserOfToken, type GameAuth } from './auth/auth.ts';
import { botActionId } from './bot-action-id.ts';
import { dealStart, matchSetup, type HostSettings, type MatchSetup } from './deal.ts';
import {
  REMATCH_WINDOW_MS,
  RESULTS_WINDOW_MS,
  RematchVote,
  rematchSets,
  type RematchPlace,
} from './rematch.ts';
import type { PushPayload } from './push/push.ts';
import { isNewcomer, Lobby, type StartedTable } from './lobby.ts';
import { CHECKOUT_HOLD_MS, CHECKOUTS, type CheckoutRegistry } from './shop/checkout-registry.ts';
import { RoomSettingsModel } from './room-settings.ts';
import { Match, recentEvents } from './match.ts';
import type { Person } from './room-people.ts';
import { MatchWriter, type MatchStore, type StorageHealth } from './persistence.ts';
import { drainDeadline } from './deploy/drain.ts';
import { RoomSnapshot, roomSnapshot, ROOM_SNAPSHOT_VERSION } from './room-snapshot.ts';
import type { Recovery, SeatRow } from './db/matches-repo.ts';
import { deviceHash } from './device.ts';
import { aliasLocale, minorAlias } from './accounts/minor-alias.ts';
import { seatRef } from './friends/seat-ref.ts';
import type { NickLocale } from './auth/nick.ts';
import {
  BOT_LEVELS,
  dealStyles,
  pendingDecisions,
  type BotLevel,
  type BotStyle,
} from '@rollisle/bots';
import { z } from 'zod';
import {
  emergencyNotices,
  eventMessages,
  frameBytes,
  HISTORY_KEPT,
  historyMessage,
  keepRecent,
  noticeMessages,
  stateMessage,
  timeoutNotice,
  type Notice,
  type EventBatch,
  type EventsMessage,
  type HistoryMessage,
  type Outgoing,
} from './outbound.ts';
import { cryptoRng, type RoomRng } from './random.ts';
import {
  BOT_DELAY_MS,
  BOT_ROUTINE_DELAY_MS,
  botSeats,
  createBot,
  RoomBots,
  roomBotLevel,
  type BotMove,
} from './room-bots.ts';
import { SoloPause, type PauseChange } from './solo-pause.ts';
import { SeatPresence } from './substitutes.ts';
import type { FirstGameStore } from './accounts/first-game.ts';
import { offerButton } from './ledger/offer.ts';
import { RoomHints } from './ledger/room-hints.ts';
import type { LedgerStore } from './ledger/store.ts';
import {
  CLIENT_IP_HEADER,
  isLoopback,
  CHALLENGE_LIMIT,
  LIMITS,
  TokenBucket,
  type RateLimitStore,
} from './rate-limit.ts';
import { tooManyRequests } from './http-guard.ts';
import { FRIEND_DOUBLE_TURNS, RoomTimers } from './timers.ts';
import { TradeGate } from './trade-gate.ts';
import { TradeResults, type TradeResult } from './analytics/trade-results.ts';
import { roleGainSteps } from './role-gains.ts';
import { runInSlices } from './slices.ts';
import { RoomCodes } from './room-code.ts';
import { metrics } from './metrics.ts';
import { challengeById, layChallenge, type Challenge } from '@rollisle/protocol/challenges';
import { reportError } from './observability/sentry.ts';
import type { RoomAnalytics } from './analytics/room-events.ts';
import { ROOM_SKIN } from './invites/invites.ts';
import { catalogueOf, SHOP_ITEMS } from './shop/catalogue.ts';
import { roomSkins, type RoomSkinCheck, type RoomSkins } from './shop/room-skins.ts';
import {
  WATCH_BACKLOG_BYTES,
  WATCH_END_MS,
  WATCH_LOAD_PERCENT,
  WATCH_RECHECK_MS,
  WATCHERS_MAX,
  type WatchedSeat,
  type WatchGate,
  type WatchRules,
} from './watch.ts';

/** D86: the waiting room lives 30 minutes. */
export const WAITING_ROOM_TTL_MS = 30 * 60 * 1000;
/** Short drops within one process: the seat waits this long before the client counts as gone (ADR 0006 §6). */
export const RECONNECT_WINDOW_SEC = 20;
/**
 * Before the start a dropped member keeps its seat (and an empty room its code) much longer: the host who went to a
 * messenger to send the code, or a phone that slept, comes back into the same room (scenario audit r1 C-1, H-2).
 * As long as the waiting room itself lives (З210, D470: 10 min lost the room of a host whose link was already in
 * the chat, scenario audit r3 g1 H-1); the room's own 30 minutes end it.
 */
export const LOBBY_RECONNECT_WINDOW_SEC = WAITING_ROOM_TTL_MS / 1000;

/** Codes of waiting rooms in this process (one machine at launch, ADR 0006). */
export const roomCodes = new RoomCodes(cryptoRng);
/** Backlog C15, D08 (spec §25 З459): how long this process remembers a match it closed after the end. */
export const ENDED_HERE_MS = 60 * 60 * 1000;

/**
 * Matches the boot code loaded and claimed, waiting for their room (#64): `matchMaker.createRoom('match',
 * { restore: matchId })` is honoured only for an id in here, so a client cannot send it.
 */
export const pendingRestores = new Map<string, Recovery>();

const RestoreOptions = z.strictObject({ restore: z.uuid() });

/** A rematch the results room asked for (#93 decision 4): the ready members, host first, and the settings. */
export interface PendingRematch {
  readonly seats: number;
  readonly settings: HostSettings;
  /**
   * Network audit r2 N5: the results room this rematch is for. A peer that already made its room answers that room
   * again (a retry after a lost answer must not make a second one).
   */
  readonly from?: string;
  /** #117: the host's own board skin, when the rematch host is the same person (never a trial skin). */
  readonly skin?: string;
  /** D12: the user of each seat of the finished match in turn order (null = a bot); the rematch moves it by 1. */
  readonly order?: readonly (string | null)[];
  /**
   * Scenario audit r4 g5 H-1 (D438): the alias scope of 13–17 players, so the same people keep the same aliases.
   * Absent = `from` (the finished match's id); set only when that match was itself a rematch.
   */
  readonly aliasScope?: string;
  readonly members: readonly {
    readonly userId: string;
    readonly finishedMatches: number | null;
    readonly botLevel: BotLevel | null;
    /** #111 decision 5: the member's device in the finished match; absent = unknown (an invited friend). */
    readonly deviceHash?: string | null;
  }[];
}

/** `matchMaker.createRoom('match', { rematch: key })` is honoured only for a key in here (random, used once). */
const pendingRematches = new Map<string, PendingRematch>();

const RematchOptions = z.strictObject({ rematch: z.uuid() });

/**
 * #99 «Реванш разом»: where the friends invited to a rematch went (finished match id → rematch room and those
 * guests). Kept a few minutes past the results room, so a guest polling after it closed still finds the room.
 */
const rematchGuestRooms = new Map<
  string,
  { readonly roomId: string; readonly guests: ReadonlySet<string>; readonly at: number }
>();
const REMATCH_GUEST_KEEP_MS = 5 * 60_000;
/** Network audit r5 H2: time a draining machine gives a decided rematch to get its room on the other slot. */
export const REMATCH_CREATE_ALLOWANCE_MS = 15_000;

/** A friend who accepted a «Реванш разом» invite: what the rematch room seats them with. */
export interface RematchGuest {
  readonly userId: string;
  readonly finishedMatches: number | null;
  readonly botLevel: BotLevel | null;
}

/** #120: the invite a «Реванш разом» guest came by and who made it (the `rematch` push links back to it). */
export interface RematchGuestVia {
  readonly inviteId: string;
  readonly invitedBy: string;
}

/** #120: a guest who asked for their status this recently is on the page and needs no push. */
export const REMATCH_GUEST_ACTIVE_MS = 10_000;

/** C14, D243: XP and league count only from max(25% of the limit, 10 min) of the match clock (D175). */
export function xpThresholdMs(limitMin: number): number {
  return Math.max(Math.floor((limitMin * 60_000) / 4), 10 * 60_000);
}

/** How long a shutting-down room waits for its queued writes (#64; Fly's kill_timeout is 60 s, #72). */
export const SHUTDOWN_FLUSH_MS = 20_000;
/** Network audit r1 H2: how long a closed room's journal keeps trying to land (a long storage outage). */
export const UNWRITTEN_GIVE_UP_MS = 30 * 60_000;

/**
 * D19 ✎ (З35, D295): «Покликати друга» works while the match clock is under half of the match limit (10:00 of 20, 20:00
 * of 40); until 23.12 it closed after round 3, about 3–4 minutes in, before a late friend usually comes. The client
 * mirrors it in match/callFriend.ts.
 */
export function callFriendWindowOpen(clockMs: number, limitMs: number): boolean {
  return clockMs * 2 < limitMs;
}
/**
 * #115 decision 7: after the end the room asks for the seats' league points this long after the previous try (the
 * meta job runs about 2 s after the finish); the tries fit in the results window (60 s).
 */
export const LEAGUE_POLL_MS = [2_000, 3_000, 5_000, 10_000, 20_000] as const;

/** #115 decision 7: league points per seat of a finished match; null = the meta job has not written them yet. */
export type LeaguePointsOf = (matchId: string) => Promise<ReadonlyArray<{
  readonly seat: number;
  readonly points: number | null;
  /** З7: why a seat of a match with another human got none. */
  readonly skip?: LeagueSkipWhy | null;
  /** g6 G3-H1: what the match gave the seat (XP, a new level, achievements). */
  readonly rewards?: {
    readonly xp: number;
    readonly level: number | null;
    readonly unlocked: readonly string[];
  };
  /** З910: the field achievements the match unlocked for the seat. */
  readonly fields?: readonly string[];
  /** Retention audit r3 M1 (З269): no XP because a bot played over half of the seat's turns. */
  readonly byBot?: true;
}> | null>;

/** #99: `call_friend` invites as the room needs them (invites/invites.ts on Postgres; fakes in tests). */
export interface CallFriendInvites {
  /**
   * Uses up a live `call_friend` invite of this match at once (single use, also under a race); returns its bot seat,
   * or null when the invite is unknown, of another match, expired or used.
   */
  claim(inviteId: string, matchId: string, now: Date): Promise<number | null>;
}

interface Metadata {
  /** Matchmaking filter for `join('match', { code })`; null once the match started. */
  code: string | null;
}

type JoinRequest =
  | { readonly kind: 'create'; readonly hints: boolean }
  | { readonly kind: 'code'; readonly code: string; readonly hints: boolean }
  | {
      readonly kind: 'rejoin';
      readonly matchId: string;
      readonly seatToken: string | null;
      readonly hints: boolean | null;
      /** #99 «Покликати друга»: a `call_friend` invite id; null on a plain rejoin. */
      readonly invite: string | null;
    }
  | { readonly kind: 'spectate'; readonly matchId: string };

/** The signed-in user a socket joined with (#69): `client.auth`, set by `MatchRoom.onAuth`. */
export interface SeatUser {
  readonly userId: string;
  /** null = unknown: without storage no finished match is ever counted, so 0 would not mean «new». */
  readonly finishedMatches: number | null;
  /** #97: lock or earned ladder level; null = unknown. */
  readonly botLevel?: BotLevel | null;
  /** #110 decision 9: what the other members see on the player card; absent = unknown (no `players` entry). */
  readonly nick?: string | null;
  readonly tag?: number | null;
  /** #111 decision 5: this socket's device hash (device.ts); null = unknown. */
  readonly deviceHash?: string | null;
  /** #112 decision 5: what the user wears (frame ring, title); absent = unknown (the wardrobe could not be read). */
  readonly appearance?: Appearance;
  /** D313, D353: suspended by moderation; such a socket only comes back to a seat it played (`suspendedMayReturn`). */
  readonly suspended?: true;
  /** D191, D431: a 13–17 player; the others see an alias in this language (minor-alias.ts), not `nick`. */
  readonly alias?: NickLocale;
  /** D431: the alias has a tag only when the player has one, so the tag tells nothing either. */
  readonly aliasTag?: true;
}

/**
 * Network audit r1 M4: the sessions this process checked lately, by a hash of the token, so a player whose session
 * the DB cannot check right now can still come back to a seat of a match running here (`onAuth` would answer 503).
 * Used only for a rejoin by match id to a live room where that user still holds a seat.
 */
const KNOWN_SESSIONS = new Map<string, SeatUser>();
export const KNOWN_SESSIONS_MAX = 20_000;

function tokenKey(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

function rememberSession(token: string, user: SeatUser): void {
  const key = tokenKey(token);
  KNOWN_SESSIONS.delete(key);
  KNOWN_SESSIONS.set(key, user);
  if (KNOWN_SESSIONS.size > KNOWN_SESSIONS_MAX) {
    const oldest = KNOWN_SESSIONS.keys().next().value;
    if (oldest !== undefined) KNOWN_SESSIONS.delete(oldest);
  }
}

function forgetSession(token: string): void {
  KNOWN_SESSIONS.delete(tokenKey(token));
}

/** Code security r4 L4 (D640): a signed-out user's sessions are not remembered for a rejoin while storage is down. */
export function forgetUserSessions(userId: string): void {
  for (const [key, user] of KNOWN_SESSIONS) if (user.userId === userId) KNOWN_SESSIONS.delete(key);
}

/** The remembered user of `token` when `options` rejoin a live room here that still holds this user's seat. */
function knownRejoin(token: string, options: unknown): SeatUser | null {
  const user = KNOWN_SESSIONS.get(tokenKey(token));
  const rejoin = JoinOptions.safeParse(options);
  if (user === undefined || !rejoin.success) return null;
  const room = [...MatchRoom.live].find((r) => r.roomId === rejoin.data.matchId);
  return room?.canReturn(user.userId) === true ? user : null;
}
/** A match id as the DB stores it; a room refused in onCreate still has Colyseus's short id. */
const STORED_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function seatUserOf(client: Client): SeatUser | null {
  const a: unknown = client.auth;
  if (typeof a !== 'object' || a === null) return null;
  const {
    userId,
    finishedMatches,
    botLevel,
    nick,
    tag,
    deviceHash,
    appearance,
    suspended,
    alias,
    aliasTag,
  } = a as Partial<SeatUser>;
  const worn = Appearance.safeParse(appearance);
  return typeof userId === 'string' &&
    (typeof finishedMatches === 'number' || finishedMatches === null)
    ? {
        userId,
        finishedMatches,
        botLevel: BOT_LEVELS.find((l) => l === botLevel) ?? null,
        ...(nick === undefined ? {} : { nick: typeof nick === 'string' ? nick : null }),
        ...(tag === undefined ? {} : { tag: typeof tag === 'number' ? tag : null }),
        deviceHash: typeof deviceHash === 'string' ? deviceHash : null,
        ...(worn.success ? { appearance: worn.data } : {}),
        ...(suspended === true ? { suspended } : {}),
        ...(alias === 'uk' || alias === 'en' ? { alias } : {}),
        ...(aliasTag === true ? { aliasTag } : {}),
      }
    : null;
}

/** #112: how long a join waits for the wardrobe before it goes on without it. */
const WARDROBE_WAIT_MS = 500;

/** Backlog C06 (З452): the user's tag, drawn on first use (friends.ts tagOf); null without a DB or on a failure. */
async function tagOf(userId: string): Promise<number | null> {
  const draw = MatchRoom.drawTag;
  if (draw === null) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // A slow DB does not hold the join, as for the wardrobe: past the wait the name goes without a tag this time.
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), WARDROBE_WAIT_MS);
    });
    return await Promise.race([draw(userId), late]);
  } catch (e) {
    console.error('tag draw failed', (e as Error).message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** #112: what the user wears; a cosmetic never keeps anyone out, so a storage error = unknown (logged). */
async function wardrobeOf(userId: string): Promise<Appearance | null> {
  const read = MatchRoom.appearance;
  if (read === null) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // A slow DB must not hold the join: past the wait the player comes in without an appearance.
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), WARDROBE_WAIT_MS);
    });
    const got = await Promise.race([read(userId), late]);
    const worn = Appearance.safeParse(got);
    return got !== null && worn.success ? worn.data : null;
  } catch (e) {
    console.error('appearance read failed', (e as Error).message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** #70: room creation per user (5 per 10 min, challenges apart); a storage error lets it through (logged). */
async function createLimit(
  store: RateLimitStore,
  userId: string,
  challenge: boolean,
): Promise<void> {
  const limit = challenge ? CHALLENGE_LIMIT : LIMITS.createUser;
  let r: Awaited<ReturnType<RateLimitStore['hit']>>;
  try {
    r = await store.hit(
      `${challenge ? 'createChallenge' : 'create'}:user:${userId}`,
      limit.windowMs,
      limit.max,
      Date.now(),
    );
  } catch (e) {
    console.error('rate limit store failed', (e as Error).message);
    return;
  }
  if (!r.allowed) throw tooManyRequests(r.retryAfterMs, 'create');
}

/** ADR 0003 §6, #72 decision 5: the client asks to update, or finishes its match on the bundle of this build. */
function versionMismatch(): ServerError {
  return new ServerError(426, `protocol version; build=${MatchRoom.serverBuild}`);
}

/**
 * `MatchRoom.onAuth` for a join by match id (rejoin, invite, rematch, spectator): refuses before Colyseus reserves a
 * seat what `onJoin` would refuse after it. http-guard already checked that the options name the match of the path.
 */
function admitJoinById(options: unknown, userId: string | null, suspended = false): void {
  if (!JoinOptions.safeParse(options).success && !SpectateOptions.safeParse(options).success)
    return;
  const req = parseJoin(options);
  if (req.kind !== 'rejoin' && req.kind !== 'spectate') return;
  const room = [...MatchRoom.live].find((r) => r.roomId === req.matchId);
  // Not here (yet): joinById answers for a room it does not know, and a restore is retried by the client.
  if (room === undefined) return;
  // Code security audit r2 H1 (D353): the seat token only says «a rejoin»; a suspended user must really hold a seat.
  if (suspended && (userId === null || !room.suspendedMayReturn(userId)))
    throw new ServerError(403, 'suspended');
  const answer = room.admitsJoinById(req, userId);
  if (answer !== true) throw answer;
  const now = Date.now();
  // Code security audit r3 L1 (D437): spectator and invite reservations count for the whole room too, so many
  // addresses cannot fill its places with joins onJoin would refuse. The room-wide cap first: a refused join then
  // holds nothing of the person's own count.
  if (req.kind === 'spectate' && !room.holdRejoin(SPECTATE_KEY, now, room.spectatorRoom()))
    throw new ServerError(403, 'too many spectators');
  if (
    req.kind === 'rejoin' &&
    req.invite !== null &&
    !room.holdRejoin(INVITE_KEY, now, INVITE_PENDING_MAX)
  )
    throw new ServerError(503, 'too many joins');
  // 503: a real client retries a moment later, like a network error; only a loop is refused.
  if (req.kind === 'rejoin' && !room.holdRejoin(rejoinKey(userId, req.seatToken), now))
    throw new ServerError(503, 'too many joins');
}

/** З930: one answer to everyone who may not watch, so it tells nothing about why. */
function watchRefused(): ServerError {
  return new ServerError(403, 'watch unavailable');
}

/** З930: `onJoin`'s check of a watcher, made before a seat is reserved and before the room says anything else. */
async function admitWatcher(options: unknown, userId: string | null): Promise<void> {
  if (MatchRoom.watch === 'open' || !SpectateOptions.safeParse(options).success) return;
  const req = parseJoin(options);
  if (req.kind !== 'spectate') return;
  const room = [...MatchRoom.live].find((r) => r.roomId === req.matchId);
  if (userId === null || room === undefined) throw watchRefused();
  await room.watcherNames(userId);
}

/** D356: whose reservations count together: the session's user, else the seat token. */
function rejoinKey(userId: string | null, seatToken: string | null): string {
  return userId !== null ? `u:${userId}` : `t:${seatToken ?? ''}`;
}

/**
 * Places of a room for Colyseus (connected clients plus seat reservations; at the cap the room locks and every join
 * is refused). Members can hold one half-open socket each while they rejoin (ADR 0006 §2), spectators have their
 * places, and the rest is room for reservations that onJoin will refuse: one address alone (code joins and spectator
 * joins are limited per IP in http-guard) cannot lock a room for its own people.
 */
function roomPlaces(seats: number): number {
  return seats * 2 + MAX_SPECTATORS + RESERVATION_HEADROOM;
}
const RESERVATION_HEADROOM = 64;
/**
 * Code security audit r2 M1 (D356): seat reservations one person (or one seat token) may hold here at once while
 * rejoining. A reservation lasts until its socket joins or Colyseus drops it (15 s), so a member sending joins in a
 * loop cannot fill the room's places and lock a dropped opponent out.
 */
export const REJOIN_PENDING_MAX = 3;
/** D437: open reservations of a room's spectators and of its invite joins, whoever holds them. */
const SPECTATE_KEY = 'spectate';
const INVITE_KEY = 'invite';
export const INVITE_PENDING_MAX = 4;
const REJOIN_PENDING_MS = 15_000;

/** What a `create` asks for: a room with these options, or a challenge (З950); null when it asks for neither. */
function parseCreate(
  options: unknown,
): (Omit<CreateMatchOptions, 'seats'> & { seats: number; challenge: Challenge | null }) | null {
  const challenge = CreateChallengeOptions.safeParse(options);
  if (challenge.success) {
    const { challenge: id, ...rest } = challenge.data;
    const table = challengeById(id);
    return { ...rest, ...CHALLENGE_ROOM, seats: 1 + table.rivals.length, challenge: table };
  }
  const match = CreateMatchOptions.safeParse(options);
  return match.success ? { ...match.data, challenge: null } : null;
}

function parseJoin(options: unknown): JoinRequest {
  const version = (o: { protocolVersion: number }): void => {
    // ADR 0003 §6: a different version is told apart from a malformed request; the client asks to update.
    if (o.protocolVersion !== PROTOCOL_VERSION) throw versionMismatch();
  };
  const create = parseCreate(options);
  if (create !== null) {
    version(create);
    return { kind: 'create', hints: create.hints ?? true };
  }
  const code = JoinByCodeOptions.safeParse(options);
  if (code.success) {
    version(code.data);
    return { kind: 'code', code: code.data.code, hints: code.data.hints ?? true };
  }
  const spectate = SpectateOptions.safeParse(options);
  if (spectate.success) {
    version(spectate.data);
    return { kind: 'spectate', matchId: spectate.data.matchId };
  }
  const rejoin = JoinOptions.safeParse(options);
  if (rejoin.success) {
    version(rejoin.data);
    // Without a seat token the session names the seat (#69); onJoin refuses it when there is none.
    return {
      kind: 'rejoin',
      matchId: rejoin.data.matchId,
      seatToken: rejoin.data.seatToken ?? null,
      hints: rejoin.data.hints ?? null,
      invite: rejoin.data.invite ?? null,
    };
  }
  throw new ServerError(400, 'invalid join options');
}

/** Room settings as the start write stores them (#63): seat count and the host settings the setup was made from. */
const StoredSettings = z.object({
  seats: z.int().min(MIN_ROOM_SEATS).max(MAX_ROOM_SEATS),
  /** #95: a «Перша гра» match keeps its preset across a restart. */
  preset: z.literal('firstGame').optional(),
  limitMin: z.int().optional(),
  stepSec: z.int().optional(),
  reserveSec: z.int().optional(),
  calmPace: z.boolean().optional(),
  learningPace: z.boolean().optional(),
  noTimers: z.boolean().optional(),
  /** #117, #119: the room's board skin when it is not the default. */
  skin: RoomSkinId.optional(),
  /** Spec §25 З5: a newcomer's solo match outside the preset, whose easy bots leave the cheapest group to it. */
  newcomerBots: z.literal(true).optional(),
});

/**
 * D267 ✎ (re-audit r5 UI 3 M1): actions that answer the turn the player is shown. After one of them the player has
 * moved past the start-of-turn event, hint and earlier playback, so the auto-end counts from it.
 */
const TURN_ANSWERS: ReadonlySet<string> = new Set([
  'ROLL',
  'JAIL_PAY',
  'JAIL_USE_PASS',
  'BUY',
  'DECLINE_BUY',
  'CARD_CHOOSE',
]);

/** #95 decision 1: «Перша гра» = 4 seats (the person and 3 easy bots), 20 min; human timers off is set on the model. */
const FIRST_GAME = { seats: 4, limitMin: 20 } as const;
const FIRST_GAME_PACE = { noTimers: true, learningPace: true } as const;
/** Spec §25 З950: a challenge counts rounds, so the match clock is as long as it goes and nobody is hurried. */
const CHALLENGE_ROOM = { limitMin: MAX_LIMIT_MIN, noTimers: true } as const;

/** JSON size of a decoded message; anything JSON cannot hold (BigInt from msgpack int64) counts as too large. */
function jsonBytes(raw: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(raw) ?? '');
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

let statesSent = 0;

function send(client: Client, msg: Outgoing | EventsMessage | HistoryMessage): void {
  // D83: room messages fit a 16 KB frame (the protocol tests bound the largest state); log if one does not. Every
  // 17th state is measured: a state too large stays so for many moves, and writing each one out as JSON only for
  // this was 5 % of the server's CPU.
  if (msg.type === 'events' || (msg.type === 'state' && statesSent++ % 17 === 0)) {
    const bytes = frameBytes(msg);
    if (bytes > MAX_FRAME_BYTES)
      console.error(`${msg.type} frame of ${bytes} bytes above the limit`);
  }
  client.send(msg.type, msg);
}

/** З930: a socket that does not keep up: what was sent to it waits in this process's memory. */
function backlogged(client: Client): boolean {
  const waiting = (client.ref as { readonly bufferedAmount?: unknown }).bufferedAmount;
  return typeof waiting === 'number' && waiting > WATCH_BACKLOG_BYTES;
}

/** A rejoin by match id to a live room here where `userId` may still come back (`suspendedMayReturn`). */
function returnsToOwnSeat(options: unknown, userId: string): boolean {
  if (!JoinOptions.safeParse(options).success) return false;
  const req = parseJoin(options);
  if (req.kind !== 'rejoin') return false;
  const room = [...MatchRoom.live].find((r) => r.roomId === req.matchId);
  return room?.suspendedMayReturn(userId) === true;
}

/** A rejoin to a seat the player already holds (its seat token), not a new place. */
function isSeatRejoin(options: unknown): boolean {
  const join = JoinOptions.safeParse(options);
  return join.success && join.data.seatToken !== undefined;
}

export class MatchRoom extends Room<{ metadata: Metadata }> {
  /** Seconds a dropped socket may come back (tests shorten it). */
  static reconnectWindowSec = RECONNECT_WINDOW_SEC;
  /** Seconds a dropped socket keeps its waiting-room seat (tests shorten it). */
  static lobbyReconnectWindowSec = LOBBY_RECONNECT_WINDOW_SEC;
  /** Wall time of match timers, ms (tests move it). */
  static now: () => number = () => Date.now();
  /** D133: a bot acts this long after a decision reaches it; tests shorten it. */
  static botDelayMs = BOT_DELAY_MS;
  /** D133 ✎: a bot's roll or end of turn comes this long after the decision (never later than `botDelayMs`). */
  static botRoutineDelayMs = BOT_ROUTINE_DELAY_MS;

  /** A bot delay slowed beyond D133 (tests that hold bots back) slows the routine moves too. */
  private static routineDelayMs(): number {
    return MatchRoom.botDelayMs > BOT_DELAY_MS ? MatchRoom.botDelayMs : MatchRoom.botRoutineDelayMs;
  }
  /** Randomness of matches: the OS CSPRNG; only the e2e entry point (`e2e-main.ts`) swaps in a scripted one. */
  static rng: RoomRng = cryptoRng;
  /** SERVER_BUILD of this process (#72): sent in `build` after `welcome` and in the 426 answer. */
  static serverBuild = 'dev';
  /** Where matches are saved (#63); null = in memory only (local dev without DATABASE_URL, unit tests). */
  static persistence: { readonly store: MatchStore; readonly health: StorageHealth } | null = null;
  /** #95: «Перша гра» once per account; null = no accounts stored (tests, no DB): always allowed. */
  static firstGame: FirstGameStore | null = null;
  /** #96: the people's ledgers; null = in memory for the match only (tests, no DB). */
  static ledger: LedgerStore | null = null;
  /**
   * Test knob (#65, ROOM_TIME_SCALE): real ms per room ms. `MatchRoom.now` runs 1/scale times faster and room wake-ups
   * are scheduled scaled down, so timers fire sooner; what is journaled does not change. 1 in production.
   */
  static timeScale = 1;
  /**
   * Guest identity (#69); null = none (unit tests and stage A: seats are bound by seat tokens only). With it, taking
   * a seat needs a session, and the seat belongs to that user (D87).
   */
  static auth: GameAuth | null = null;
  /** #70: shared counters; the room checks room creation per user (the IP limits run in http-guard). */
  static limits: RateLimitStore | null = null;
  /** З880: with this many matches in play here a new room is refused (capacity.ts); null = never. */
  static capacity: number | null = null;
  /** As many matches in play on this process as it holds. Waiting rooms cost next to nothing and do not count. */
  static full(): boolean {
    return MatchRoom.loadedTo(100);
  }
  /** Matches in play have reached this share of the capacity. */
  private static loadedTo(percent: number): boolean {
    if (MatchRoom.capacity === null) return false;
    let playing = 0;
    for (const r of MatchRoom.live) if (r.phase === 'playing') playing += 1;
    return playing * 100 >= MatchRoom.capacity * percent;
  }
  /** З930: who may watch a match (watch.ts); `open` = anyone with its id (the load test, tests). */
  static watch: WatchGate = 'open';
  /** З930: tests shorten these. */
  static watchRecheckMs = WATCH_RECHECK_MS;
  static watchEndMs = WATCH_END_MS;
  /** Watchers of every match of this process. */
  static watchersHere(): number {
    let n = 0;
    for (const r of MatchRoom.live) n += r.spectators.size;
    return n;
  }
  /** З930: `userId` changed friends, blocks or the visible status: the matches they sit in or watch ask again. */
  static watchChanged(userId: string): void {
    for (const r of MatchRoom.live)
      if (r.lobby.slotOfUser(userId) !== null || r.watcherUsers().includes(userId))
        void r.recheckWatchers();
  }
  /** З930: which of `friends` sit in a match `viewer` may watch right now, with that match's id. */
  static async watchedMatches(
    viewer: string,
    friends: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    const found = new Map<string, string>();
    for (const r of MatchRoom.live) {
      if (!r.watchable() || !friends.some((id) => r.lobby.slotOfUser(id) !== null)) continue;
      try {
        const names = await r.watcherNames(viewer);
        for (const s of r.watchedSeats() ?? [])
          if (s.here && names.has(s.userId)) found.set(s.userId, r.roomId);
      } catch (e) {
        if (!(e instanceof ServerError)) throw e;
      }
    }
    return found;
  }
  /**
   * #110 decision 5: users among `others` with a block with `userId` either way (friends/friends.ts blockedAmong);
   * null = no blocks (tests, no DB).
   */
  static blocks: {
    blockedAmong(userId: string, others: readonly string[]): Promise<string[]>;
  } | null = null;
  /** #99 «Покликати друга»; null = off (no DB): an invite join is refused. */
  static invites: CallFriendInvites | null = null;
  /** #100: product events (game_start, rematch, invite_first_roll); null = off (no DB or no pid key, tests). */
  static analytics: RoomAnalytics | null = null;
  /** #120: a push to a user (fire and forget; the policy may drop it); null = pushes off. */
  static push: ((userId: string, payload: PushPayload) => void) | null = null;
  /** #111 decision 5: the key of seat device hashes (device.ts); null = no hashes, so no league (fail closed). */
  static deviceKey: Buffer | null = null;
  /** #115 decision 7: league points of a finished match's seats (meta/league-store.ts); null = off (no DB). */
  static leaguePoints: LeaguePointsOf | null = null;
  static leaguePollMs: readonly number[] = LEAGUE_POLL_MS;
  /** #237 decision 7: web checkouts open now; a member who pays holds the host's start up to 2 min. */
  static checkouts: CheckoutRegistry = CHECKOUTS;
  /** #117 decision 5, #119 decision 6: which skins a host may give the room; without a DB the base skins only. */
  static skins: RoomSkins = roomSkins(null, catalogueOf(SHOP_ITEMS));
  /** #112 decision 5: what a user wears (shop/appearance.ts appearanceOf); null = off (no DB): nobody shows any. */
  static appearance: ((userId: string) => Promise<Appearance>) | null = null;
  /** Backlog C06 (З452): draws the tag of a user who has none (friends.ts tagOf); null without a DB. */
  static drawTag: ((userId: string) => Promise<number>) | null = null;
  /** Group 3 L2: nicks of a restored match's seat users (room-people.ts); null without a DB. */
  static people:
    ((userIds: readonly string[], matchId: string) => Promise<Map<string, Person>>) | null = null;

  /**
   * Runs at matchmaking, before a seat is reserved (spec #69 §5): the session token arrives as the Colyseus auth
   * token. A bad token is 401. Without a token only a spectator or a seat-token rejoin may come in.
   */
  static override async onAuth(
    token: string | undefined,
    options: unknown,
    context?: { readonly headers?: Headers },
  ): Promise<SeatUser | true> {
    const auth = MatchRoom.auth;
    if (auth === null) return true;
    if (token !== undefined && token !== '') {
      let user: Awaited<ReturnType<typeof seatUserOfToken>>;
      try {
        user = await seatUserOfToken(auth, token);
      } catch (e) {
        console.error('session check failed', (e as Error).message);
        // M4: storage is down, but a member of a match running here comes back to the seat.
        const known = knownRejoin(token, options);
        if (known === null) throw new ServerError(503, 'auth unavailable');
        admitJoinById(options, known.userId, known.suspended === true);
        return known;
      }
      if (user === null) {
        // Signed out, revoked or waiting for deletion: never let it in while storage is down either.
        forgetSession(token);
        throw new ServerError(401, 'invalid session');
      }
      // D313: a suspended account takes no new place until the suspension ends (the client names the appeal
      // address). A seat it already holds is not taken: coming back with its seat token stays allowed (D67).
      // Code security audit r3 L3 (D435): from a new device (no seat token) it comes back by the match id alone.
      if (user.suspended && !isSeatRejoin(options) && !returnsToOwnSeat(options, user.id))
        throw new ServerError(403, 'suspended');
      const ip = context?.headers?.get(CLIENT_IP_HEADER) ?? 'unknown';
      const create = parseCreate(options);
      if (MatchRoom.limits !== null && !isLoopback(ip) && create !== null) {
        await createLimit(MatchRoom.limits, user.id, create.challenge !== null);
      }
      if (create?.preset === 'firstGame') {
        // #95 decision 1, D176: one per account, used up here at once (the preset starts on join), so parallel
        // creates cannot both pass and a crash still counts.
        let ok: boolean;
        try {
          ok = (await MatchRoom.firstGame?.claim(user.id, new Date(MatchRoom.now()))) ?? true;
        } catch (e) {
          console.error('first game claim failed', (e as Error).message);
          throw new ServerError(503, 'storage unavailable');
        }
        if (!ok) throw new ServerError(400, 'first game used');
      }
      await admitWatcher(options, user.id);
      admitJoinById(options, user.id, user.suspended);
      // Matches are counted only where they are stored (#63); in memory the count says nothing (D132).
      const counted = MatchRoom.persistence !== null;
      // A spectator's appearance is never shown, so it is not read.
      const appearance = SpectateOptions.safeParse(options).success
        ? null
        : await wardrobeOf(user.id);
      // Backlog C06 (spec §25 З452): the tag next to the nick is drawn here if the player has none yet, so the room
      // shows the name the friends list will show and it does not change mid-match (it used to appear only after a
      // rejoin, once the friends list had drawn it). A failure keeps the name without a tag.
      const tag = user.tag ?? (await tagOf(user.id));
      const seatUser: SeatUser = {
        userId: user.id,
        finishedMatches: counted ? user.finishedMatches : null,
        botLevel: user.botLevel,
        // D191, D431: a 13–17 player's nick and tag stay hidden; the room shows an alias (`notePerson`).
        nick: user.minor ? null : user.nick,
        tag: user.minor ? null : tag,
        ...(user.minor ? { alias: aliasLocale(user.nick) } : {}),
        ...(user.minor && tag !== null ? { aliasTag: true as const } : {}),
        deviceHash: deviceHash(MatchRoom.deviceKey, context?.headers?.get('user-agent'), ip),
        ...(appearance === null ? {} : { appearance }),
        ...(user.suspended ? { suspended: true as const } : {}),
      };
      rememberSession(token, seatUser);
      return seatUser;
    }
    if (SpectateOptions.safeParse(options).success) {
      await admitWatcher(options, null);
      admitJoinById(options, null);
      return true;
    }
    const rejoin = JoinOptions.safeParse(options);
    if (rejoin.success && rejoin.data.seatToken !== undefined) {
      admitJoinById(options, null);
      return true;
    }
    throw new ServerError(401, 'session required');
  }

  /**
   * Would `onJoin` let this join by match id in? The same answers, given before a seat is reserved, so a join that
   * `onJoin` would refuse does not hold one of the room's places until the reservation times out. True also for an
   * invite join (`joinByInvite` checks the invite) and while the match is not set up (onJoin answers then).
   */
  admitsJoinById(
    req: Extract<JoinRequest, { kind: 'rejoin' | 'spectate' }>,
    userId: string | null,
  ): true | ServerError {
    if (req.kind === 'spectate') {
      if (this.match === null) return new ServerError(404, 'no match');
      // З930: the friends' places are counted by person (`watcherPlace`), checked just before this.
      if (MatchRoom.watch === 'open' && this.spectators.size >= MAX_SPECTATORS)
        return new ServerError(403, 'too many spectators');
      return true;
    }
    if (userId !== null && this.lobby.slotOfUser(userId) !== null) return true;
    const slot = req.seatToken === null ? null : this.lobby.slotOfToken(req.seatToken);
    if (slot === null && req.invite !== null) {
      // joinByInvite checks and uses the invite itself (rate-limited per IP in http-guard).
      if (userId === null || MatchRoom.invites === null || !this.callFriendOpen())
        return new ServerError(403, 'invite unavailable');
      return true;
    }
    // Scenario audit r6 group 1 L-1 (spec §25 З403): removed while away, the old seat's rejoin hears the truth.
    if (slot === null && userId !== null && this.kickedUsers.has(userId))
      return new ServerError(403, 'kicked');
    if (slot === null)
      return new ServerError(403, userId === null ? 'unknown seat token' : 'no seat');
    const owner = this.lobby.member(slot)?.userId ?? null;
    if (userId !== null && owner !== null && owner !== userId)
      return new ServerError(403, 'seat of another user');
    return true;
  }
  /** SIGTERM (#64): no new rooms or code joins; running matches are saved and closed with 4104. */
  static draining = false;
  /** Deploy drain (#72): no new rooms here (routing sends them elsewhere); own waiting rooms and matches go on. */
  static deployDraining = false;
  /** #93: results room after the end and the rematch vote window (tests shorten them). */
  static resultsWindowMs = RESULTS_WINDOW_MS;
  static rematchWindowMs = REMATCH_WINDOW_MS;
  /**
   * Backlog C15, D08 (spec §25 З459): matches whose room closed here after the end (results and rematch vote over),
   * and when, for an hour (`ENDED_HERE_MS`): a rejoin hears at once that the match is over.
   */
  private static readonly endedAt = new Map<string, number>();
  static noteEnded(matchId: string, now: number = Date.now()): void {
    for (const [id, at] of MatchRoom.endedAt) {
      if (now - at < ENDED_HERE_MS) break;
      MatchRoom.endedAt.delete(id);
    }
    MatchRoom.endedAt.delete(matchId);
    MatchRoom.endedAt.set(matchId, now);
  }
  /**
   * Lobby crash (spec §25 З512): waiting rooms closed here without a start (expired, emptied), for an hour: their row
   * may still read `waiting` while its abandon is written (or failed), and they were not lost with a crash.
   */
  private static readonly lobbyClosedAt = new Map<string, number>();
  static noteLobbyClosed(matchId: string, now: number = Date.now()): void {
    for (const [id, at] of MatchRoom.lobbyClosedAt) {
      if (now - at < ENDED_HERE_MS) break;
      MatchRoom.lobbyClosedAt.delete(id);
    }
    MatchRoom.lobbyClosedAt.set(matchId, now);
  }
  static lobbyClosedHere(matchId: string, now: number = Date.now()): boolean {
    const at = MatchRoom.lobbyClosedAt.get(matchId);
    return at !== undefined && now - at < ENDED_HERE_MS;
  }
  static forgetEnded(matchId: string): void {
    MatchRoom.endedAt.delete(matchId);
  }
  static endedHere(matchId: string, now: number = Date.now()): boolean {
    const at = MatchRoom.endedAt.get(matchId);
    return at !== undefined && now - at < ENDED_HERE_MS;
  }
  /** A code join found no waiting room: did a match of this process start from a room with this code? */
  static startedWithCode(code: string): boolean {
    return [...MatchRoom.live].some((r) => r.startedCode === code);
  }

  /**
   * Scenario audit r7 group 3 L-2 (spec §25 З446): the room code the match `roomId` of this process started from;
   * null for none (a preset, a restored match, another process), so the caller keeps its general answer.
   */
  static startedCodeOf(roomId: string): string | null {
    for (const r of MatchRoom.live) if (r.roomId === roomId) return r.startedCode;
    return null;
  }

  /** Scenario audit r3 g1 M-4: may a friend still call someone into that match (a bot seat, under half the clock)? */
  static startedCallable(code: string): boolean {
    // A match started on another machine (#72 drain) is not known here: keep the general «Партія вже йде».
    const here = [...MatchRoom.live].filter((r) => r.startedCode === code);
    return here.length === 0 || here.some((r) => r.callFriendOpen());
  }

  /** Rooms of this process, for the shutdown. */
  static readonly live = new Set<MatchRoom>();
  /**
   * Network audit r1 H2: journals of disposed rooms still being written (storage was down when the room closed, e.g.
   * a match that finished during an outage). The shutdown waits for them like for the rooms.
   */
  static readonly unwritten = new Set<Promise<boolean>>();

  /** Network audit r1 H2: keeps `writer` writing after its room is gone, on process timers, until it lands. */
  static keepWriting(matchId: string, writer: MatchWriter): void {
    console.error(`match ${matchId}: room closed with unwritten journal, still writing`);
    const done = writer.handOver(
      {
        now: () => MatchRoom.now(),
        setTimer: (fn, ms) => {
          const t = setTimeout(fn, ms * MatchRoom.timeScale);
          return { clear: () => clearTimeout(t) };
        },
        // D81: another machine owns the match now; its journal is that machine's.
        onConflict: () => writer.stop(),
        // No room, no clients: nothing stands or resumes.
        onPause: () => undefined,
        onResume: () => undefined,
      },
      UNWRITTEN_GIVE_UP_MS,
    );
    MatchRoom.unwritten.add(done);
    void done.then((landed) => {
      MatchRoom.unwritten.delete(done);
      if (landed) console.log(`match ${matchId}: journal of the closed room written`);
    });
  }

  // Seat and spectator limits live in the lobby and onJoin; maxClients only caps the room's places (`roomPlaces`).
  override maxClients = roomPlaces(2);

  private lobby!: Lobby;
  private setup!: MatchSetup;
  private settings!: RoomSettingsModel;
  private code: string | null = null;
  /** The waiting room's code once its match started: a late code join is told «Партія вже йде» (http-guard). */
  private startedCode: string | null = null;
  private creatorJoined = false;
  /** #110 decision 5: code joins wait for each other's block check, so two blocked people cannot slip in at once. */
  private codeJoins: Promise<void> = Promise.resolve();
  /** #110 decision 9: nick and tag of the users who joined this room (on this machine), for `players`, `lobbyNicks`. */
  private readonly people = new Map<string, { nick: string | null; tag: number | null }>();
  /** D431: users of `people` shown by an alias; their own sockets get no name for them (the client uses its own). */
  private aliasedSet: Set<string> | undefined;
  /** Made on first use, so rooms built without the constructor (tests of single methods) have it too. */
  private get aliased(): Set<string> {
    this.aliasedSet ??= new Set();
    return this.aliasedSet;
  }
  /** D438: a rematch's scope of 13–17 aliases (the match it follows); unset = this room's id. */
  private aliasScopeSet: string | undefined;
  /** D431, D438: what scopes the 13–17 aliases of this room (invite previews name a host by it too). */
  get aliasScope(): string {
    return this.aliasScopeSet ?? this.roomId;
  }
  /** #112 decision 5: what the users who joined this room wear, for `lobbyAppearance` and `appearance`. */
  private readonly looks = new Map<string, Appearance>();
  /** #100 `via_invite`: waiting-room slots taken by the room code or its link (not the creator, not a rematch). */
  private readonly viaCode = new Set<number>();
  /** #100: a rematch room; its people's `finishedMatches` predate the match that just ended. */
  private isRematch = false;
  /** #100: «Покликати друга» seats whose friend has not rolled yet, with the user and the invite they came by. */
  /** #111 decision 5: device hash of each user's latest socket here (null = unknown). */
  private readonly devices = new Map<string, string | null>();
  /** D353: this room continues a stored match (`restore`), so its seats were taken before this process. */
  private restoredMatch = false;
  /** D353: users whose socket joined this room (a rematch seats its members before anyone joins). */
  private readonly joinedUsers = new Set<string>();
  private readonly friendFirstRolls = new Map<SeatId, { userId: string; inviteId: string }>();
  /** #99 «Реванш разом»: friends who accepted a rematch invite, by user, in accept order. */
  private readonly rematchGuests = new Map<string, RematchGuest>();
  /** З466: the guests' public names (an alias for a 13–17 player), as far as they could be read. */
  private readonly guestNicks = new Map<string, string>();
  /** #120: when each guest last asked for their status (polling the page). */
  private readonly guestPolledAt = new Map<string, number>();
  /** #120: the invite each guest came by. */
  private readonly guestVia = new Map<string, RematchGuestVia>();
  /** #99 «Реванш разом»: the rematch room is being created (its guests still wait for it). */
  private rematchCreating = false;
  private expiry: Delayed | null = null;
  private match: Match | null = null;

  /**
   * #109: the user holds a seat in this room before or during its match. Their account is not deleted then, or the
   * start would write a seat for a user that no longer exists. A restored room has its seats in the database already.
   */
  holdsSeat(userId: string): boolean {
    const lobby = this.lobby as Lobby | undefined;
    // #99 «Реванш разом»: an accepted friend gets a seat in the rematch until the vote is decided.
    if (this.rematchGuests.has(userId) && this.rematch?.done !== true && !this.shuttingDown)
      return true;
    // Code security r4 L1 (D641): a member who voted for the rematch holds its seat there too, until the rematch room
    // is made (it seats them by user): a sign-in that merges or deletes this user would leave that seat to nobody.
    if (this.phase === 'finished' && this.votedForRematch(userId)) return true;
    return this.phase !== 'finished' && lobby !== undefined && lobby.slotOfUser(userId) !== null;
  }

  private votedForRematch(userId: string): boolean {
    const vote = this.rematch;
    if (vote === null || this.shuttingDown || (vote.done && !this.rematchCreating)) return false;
    const slot = this.lobby.slotOfUser(userId);
    const seat = slot === null ? null : this.lobby.seatOf(slot);
    // One who voted and then went home (or left the match) gets no rematch seat, so holds none either (З356).
    return seat !== null && vote.hasVoted(seat) && this.rematchSeats().has(seat);
  }

  /**
   * Network audit r1 H3: this user's seat here is still theirs to come back to: the match is in play, the seat is
   * active and was not left on purpose (D243). The room rejoins it by session. Before the start, a waiting-room seat
   * left by a closed tab (network audit r2 N10). `outOfGame`: also a surrendered or bankrupt seat, to watch.
   */
  canReturn(userId: string, outOfGame = true): boolean {
    const match = this.match;
    if (this.shuttingDown) return false;
    if (match === null) return this.heldWaitingSeat(userId);
    if (match.state.status === 'finished') return false;
    const slot = this.lobby.slotOfUser(userId);
    const seat = slot === null ? null : this.lobby.seatOf(slot);
    if (seat === null || this.leftSeats.has(seat)) return false;
    if (match.state.seats.find((x) => x.seat === seat)?.status === 'active') return true;
    // Scenario audit r4 group 2 M-2: a surrendered or bankrupt seat whose tab closed comes back to watch its own
    // match to the end, as a reload would keep it (the same seat view, nothing more); not after «На головну».
    return outOfGame && !this.wentHome.has(seat);
  }

  /** D356: reservations of a rejoin by key (`rejoinKey`), as times; a join of that key frees one. */
  private pendingRejoinsMap: Map<string, number[]> | undefined;
  /** Made on first use, so rooms built without the constructor (tests of single methods) have it too. */
  private get pendingRejoins(): Map<string, number[]> {
    this.pendingRejoinsMap ??= new Map();
    return this.pendingRejoinsMap;
  }

  /** D356: room for one more reservation of `key`? Counts it when there is. */
  holdRejoin(key: string, now: number, max = REJOIN_PENDING_MAX): boolean {
    const live = (this.pendingRejoins.get(key) ?? []).filter((t) => now - t < REJOIN_PENDING_MS);
    const ok = live.length < max;
    if (ok) live.push(now);
    if (live.length > 0) this.pendingRejoins.set(key, live);
    else this.pendingRejoins.delete(key);
    return ok;
  }

  /** D437: spectator places not taken yet by a socket. */
  spectatorRoom(): number {
    // З930: a person who opens a second tab takes over their own place, so it is not a new one.
    if (MatchRoom.watch !== 'open') return MAX_SPECTATORS;
    return Math.max(0, MAX_SPECTATORS - this.spectators.size);
  }

  /** D356: a reservation of `key` became a socket: it frees one place in the count (the oldest). */
  private releaseRejoin(key: string): void {
    const live = this.pendingRejoins.get(key);
    if (live === undefined) return;
    live.shift();
    if (live.length === 0) this.pendingRejoins.delete(key);
  }

  /**
   * Network audit r2 N10: before the start, a seat whose tab closed: dropped and still held for the waiting-room
   * window. A connected seat is in use (another tab of the same session), so the hub does not offer to take it.
   */
  private heldWaitingSeat(userId: string): boolean {
    const lobby = this.lobby as Lobby | undefined;
    if (lobby === undefined || lobby.started) return false;
    const slot = lobby.slotOfUser(userId);
    return slot !== null && lobby.member(slot)?.connected === false;
  }

  /** Network audit r2 N10: the room is a waiting room of this process (no match yet). */
  static isWaitingRoom(roomId: string): boolean {
    for (const room of MatchRoom.live) if (room.roomId === roomId) return room.match === null;
    return false;
  }

  /**
   * Code security audit r2 H1 (D313, D353): a suspended user comes back only to a match in play where they hold an
   * active seat they already joined here (a restored match: any of its seats, nobody has joined it yet). A seat in a
   * rematch or one offered by «Покликати друга» is a new place, refused like any other.
   */
  suspendedMayReturn(userId: string): boolean {
    // A waiting room (network audit r2 N10) is not a match in play.
    return (
      this.match !== null &&
      this.canReturn(userId, false) &&
      (this.restoredMatch || this.joinedUsers.has(userId))
    );
  }

  /**
   * Scenario audit r7 group 3 (spec §25 З407): a match just claimed for «Повернутися в партію» applies what fell due
   * while nobody held it (a pause that ran out ends it) before the answer names it.
   */
  static settleRestored(matchId: string): void {
    for (const room of MatchRoom.live) if (room.roomId === matchId) room.fireDue();
  }

  /** Network audit r1 H3: the match of this process that `userId` can come back to («Повернутися в партію»). */
  static returnMatchOf(userId: string, suspended = false): string | null {
    // Scenario audit r4 group 2 M-2: a seat still in play (or a waiting room) first; one only to watch after it, and
    // never for a suspended account (its rejoin is refused there).
    for (const room of MatchRoom.live) if (room.canReturn(userId, false)) return room.roomId;
    if (suspended) return null;
    for (const room of MatchRoom.live) if (room.canReturn(userId)) return room.roomId;
    return null;
  }

  /** D314: the user in a seat, for a block or a report from the waiting room (which shows seats, not ids). */
  userOfSlot(slot: number): string | null {
    return (this.lobby as Lobby | undefined)?.member(slot)?.userId ?? null;
  }

  /** #99 «Реванш разом»: a person of this match (results screen included), who may invite a friend to the rematch. */
  isMatchPerson(userId: string): boolean {
    const lobby = this.lobby as Lobby | undefined;
    return lobby?.started === true && lobby.slotOfUser(userId) !== null;
  }

  /**
   * #99: what an invite into this waiting room and its preview may know: the code, the host's user and the seats
   * taken. Null once the match started or for a room without a code («Перша гра»): no code joins there.
   */
  get waitingRoom(): {
    readonly code: string;
    readonly hostUserId: string | null;
    readonly taken: number;
    readonly seats: number;
  } | null {
    const lobby = this.lobby as Lobby | undefined;
    if (lobby === undefined || lobby.started || this.code === null) return null;
    const host = lobby.host;
    return {
      code: this.code,
      hostUserId: host === null ? null : (lobby.member(host)?.userId ?? null),
      taken: lobby.list().length,
      seats: lobby.seats,
    };
  }

  /** #117: the board skin an invite preview shows. */
  get roomSkin(): string {
    return this.skin;
  }

  /** #99 decision 3 (D148): tells the host's sockets that someone cannot join; nothing about who. */
  notifyHostCannotJoin(): void {
    const host = (this.lobby as Lobby | undefined)?.host ?? null;
    if (host === null) return;
    const seq = this.match?.state.seq ?? 0;
    for (const c of this.clients)
      if (this.slotBySession.get(c.sessionId) === host)
        send(c, { type: 'notice', seq, notice: { kind: 'cannotJoin' } });
  }

  /**
   * #99 «Покликати друга» (D19): may a friend take the bot of engine `seat` now? A running match (not «Перша гра»)
   * while its clock is under half of the limit (D19 ✎ З35), the seat a lobby bot's (never a substitute of a human, #67) and still in the game.
   */
  canCallFriend(seat: number): boolean {
    const match = this.match;
    const table = this.lobby?.startedTable ?? null;
    if (match === null || table === null || this.fixedRoom || this.shuttingDown) return false;
    const st = match.state;
    if (st.status !== 'playing' && st.status !== 'rolePick') return false;
    if (!this.callFriendWindow()) return false;
    if (table.participants[seat]?.kind !== 'bot') return false;
    return st.seats.find((x) => x.seat === seat)?.status === 'active';
  }

  /** D19 ✎ (З35): the match clock is still under half of the limit (no timers yet = the match has just started). */
  private callFriendWindow(): boolean {
    const match = this.match;
    if (match === null) return false;
    const clockMs = this.timers?.clockMs ?? 0;
    return callFriendWindowOpen(clockMs, match.state.settings.matchLimitMin * 60_000);
  }

  /** #99: some bot seat of this match can be taken by a «Покликати друга» invite now. */
  private callFriendOpen(): boolean {
    return (
      this.lobby.startedTable?.participants.some((_, seat) => this.canCallFriend(seat)) === true
    );
  }

  /**
   * #99 decision 2: what the preview of a `call_friend` link may show while it can still be used: seats taken by
   * people and all seats. Null once no bot seat can be taken (past half of the clock, finished).
   */
  get callFriendTable(): { readonly taken: number; readonly seats: number } | null {
    const table = this.lobby?.startedTable ?? null;
    if (table === null || !table.participants.some((_, seat) => this.canCallFriend(seat)))
      return null;
    return {
      taken: table.participants.filter((p) => p.kind === 'human').length,
      seats: table.participants.length,
    };
  }

  /**
   * #99 «Реванш разом» (D19): may a friend be invited to this match's rematch now? Past half of a running match's clock
   * (before it a bot seat is «Покликати друга») or on the results screen before the vote is decided; not in «Перша
   * гра»; while a seat of the table played by a bot is left for one more guest.
   */
  canInviteToRematch(): boolean {
    const match = this.match;
    const table = this.lobby?.startedTable ?? null;
    if (match === null || table === null || this.fixedRoom || this.shuttingDown) return false;
    const st = match.state;
    if (st.status === 'finished') {
      if (this.rematch === null || this.rematch.done) return false;
    } else if (st.status !== 'playing' && st.status !== 'rolePick') return false;
    else if (this.callFriendWindow()) return false;
    const bots = table.participants.filter((p) => p.kind === 'bot').length;
    return this.rematchGuests.size < bots;
  }

  /**
   * #99 «Реванш разом»: a friend accepts a rematch invite of this match. Refused (false) when no seat is left, the
   * user already plays here, or a block with any person of the match or another guest either way (#110, no reason
   * given). Accepting twice is fine. One check at a time with code and invite joins, as for blocks there.
   */
  acceptRematchGuest(guest: RematchGuest, via?: RematchGuestVia): Promise<boolean> {
    const turn = this.codeJoins.then(async () => {
      if (this.rematchGuests.has(guest.userId)) return true;
      const open = (): boolean =>
        this.canInviteToRematch() && this.lobby.slotOfUser(guest.userId) === null;
      if (!open()) return false;
      const blocks = MatchRoom.blocks;
      if (blocks !== null) {
        const others = [
          ...this.lobby
            .list()
            .flatMap((m) => (m.userId === null || m.userId === guest.userId ? [] : [m.userId])),
          ...this.rematchGuests.keys(),
        ];
        if (others.length > 0 && (await blocks.blockedAmong(guest.userId, others)).length > 0)
          return false;
      }
      // Checked again after the await: the vote, the seats or the user's own seat may have moved meanwhile.
      if (!open()) return false;
      this.rematchGuests.set(guest.userId, guest);
      if (via !== undefined) this.guestVia.set(guest.userId, via);
      // Not awaited: the friend's answer does not wait for a name the table sees.
      void this.nameGuest(guest.userId);
      return true;
    });
    this.codeJoins = turn.then(
      () => undefined,
      () => undefined,
    );
    return turn;
  }

  /** З466: reads the guest's public name, then tells every seat who joins the rematch (without it when it failed). */
  private async nameGuest(userId: string): Promise<void> {
    try {
      const person = (await MatchRoom.people?.([userId], this.aliasScope))?.get(userId);
      if (person?.nick != null && person.nick.length > 0 && person.nick.length <= MAX_PLAYER_NICK)
        this.guestNicks.set(userId, person.nick);
    } catch (e) {
      console.error('rematch guest name read failed', (e as Error).message);
      reportError('rematch guest name read', e);
    }
    if (this.shuttingDown || this.disposed) return;
    for (const c of this.clients) if (this.viewerOf(c)?.kind === 'seat') this.sendRematchGuests(c);
  }

  private sendRematchGuests(client: Client): void {
    if (this.rematchGuests.size === 0) return;
    const nicks = [...this.rematchGuests.keys()].map((id) => this.guestNicks.get(id) ?? null);
    send(client, { type: 'rematchGuests', nicks });
  }

  /** #99 «Реванш разом» preview: seats played by people (and guests already in) and all seats of the started table. */
  get table(): { readonly taken: number; readonly seats: number } | null {
    const table = this.lobby?.startedTable ?? null;
    if (table === null) return null;
    const people = table.participants.filter((p) => p.kind === 'human').length;
    return { taken: people + this.rematchGuests.size, seats: table.participants.length };
  }

  /**
   * #99 «Реванш разом»: what a guest of this room's rematch waits for: `waiting` until the vote is decided, then the
   * rematch room's id, or `gone` (no rematch, not a guest, or no seat was left for them). `hidden`: their page asks
   * from the background, so nobody looks at it and the push is due (spec §25 З1061).
   */
  rematchGuestStatus(
    userId: string,
    hidden = false,
  ): 'waiting' | 'gone' | { readonly roomId: string } {
    if (hidden) this.guestPolledAt.delete(userId);
    else if (this.rematchGuests.has(userId)) this.guestPolledAt.set(userId, MatchRoom.now());
    const went = MatchRoom.rematchGuestRoom(this.roomId, userId);
    if (went !== null) return { roomId: went };
    if (!this.rematchGuests.has(userId) || this.shuttingDown) return 'gone';
    // The vote is decided before the rematch room exists: its guests wait for it.
    return this.rematch?.done === true && !this.rematchCreating ? 'gone' : 'waiting';
  }

  /**
   * Scenario audit r1 group 4 M8: how far the match a «Реванш разом» guest waits for has come (the clock at its last
   * action and the limit), so the waiting screen can say about how long; null when it does not run.
   */
  rematchGuestClock(): { readonly clockMs: number; readonly limitMs: number } | null {
    const match = this.match;
    const timers = this.timers;
    if (match === null || timers === null || match.state.status !== 'playing') return null;
    return {
      clockMs: Math.max(0, Math.floor(timers.clockMs)),
      limitMs: match.state.settings.matchLimitMin * 60_000,
    };
  }

  /**
   * З466: who a «Реванш разом» guest waits for (public names of the people at the table who have not left), and once
   * the match is over, how long the vote can still run (0 = decided, the rematch room is being made).
   */
  rematchGuestTable(): { readonly names: readonly string[]; readonly endsInMs: number | null } {
    const places = this.rematchPlaces();
    const names = (this.lobby.startedTable?.participants ?? []).flatMap((p, seat) => {
      if (p.kind !== 'human' || places.get(seat as SeatId) === 'left') return [];
      const userId = this.lobby.member(p.slot)?.userId ?? null;
      const nick = userId === null ? null : (this.people.get(userId)?.nick ?? null);
      return nick === null ? [] : [nick];
    });
    const vote = this.rematch;
    if (vote === null) return { names, endsInMs: null };
    const until = vote.done ? 0 : (vote.deadlineAt ?? vote.closeAt) - MatchRoom.now();
    return { names, endsInMs: Math.max(0, Math.floor(until)) };
  }

  /** #99 «Реванш разом»: the rematch room a guest of finished match `matchId` was seated in; null if none. */
  static rematchGuestRoom(matchId: string, userId: string): string | null {
    const went = rematchGuestRooms.get(matchId);
    if (went === undefined || MatchRoom.now() - went.at > REMATCH_GUEST_KEEP_MS) return null;
    return went.guests.has(userId) ? went.roomId : null;
  }

  /** #74: `rooms_active{phase}`: waiting room, match in play (or paused), or finished and waiting for its results. */
  get phase(): 'waiting' | 'playing' | 'finished' {
    if (this.match === null) return 'waiting';
    return this.match.state.status === 'finished' ? 'finished' : 'playing';
  }
  private timers: RoomTimers | null = null;
  private bots: RoomBots | null = null;
  /** Who plays each human seat, disconnect budgets and turn counters (#67). */
  private seatPresence: SeatPresence | null = null;
  /** #68 «Пауза в соло» and «Без таймерів» idle prompt: only in a match with one person. */
  private solo: SoloPause | null = null;
  /**
   * Scenario audit r6 g3 C-1 (spec §25 З401, З405): seats whose tab is in the background (their last tab state). A
   * room with people pauses when every connected person at the table has it hidden (syncPause).
   */
  private readonly tabHidden = new Set<SeatId>();
  /** З401, З405: the pause of a room with people when nobody at the table is there (`solo` rules, no idle pause). */
  private lonePause: SoloPause | null = null;
  /** The pause the room keeps: the solo one, or the one for the last person at the table. */
  private get pause(): SoloPause | null {
    return this.solo ?? this.lonePause;
  }
  private soloSaves: Promise<void> = Promise.resolve();
  /** Spec §25 З425: snapshots for «Вийти», in order, apart from the pause writes (they wait for the journal). */
  private leftSaves: Promise<void> = Promise.resolve();
  private writer: MatchWriter | null = null;
  private shuttingDown = false;
  /** Epoch ms of the match start (stored `started_at` after a restore), for the deploy drain deadline (#72). */
  private startedAtMs = 0;
  /** Host settings the match started with: a rematch starts with the same (#93 decision 4). */
  private startSettings: HostSettings = {};
  /** #117 decision 5, #119: the board skin the host gave the room (`skin.ua` by default). */
  private skin: string = ROOM_SKIN;
  /** #119 decision 6 (D208): a skin the host does not own, for one solo match with bots. */
  private skinTrial = false;
  /** The host slot that chose the skin; another host, or a second person with a trial skin, takes it back. */
  private skinHost: number | null = null;
  /** The person whose own skin the match plays: a rematch keeps it while they host it. */
  private skinOwner: string | null = null;
  /** One ownership check at a time per room: a host cannot flood the DB with skin commands. */
  private skinChecking = false;
  /** #93: the results screen after the end, with the rematch vote; null while the match runs. */
  private rematch: RematchVote | null = null;
  private rematchWake: Delayed | null = null;
  /** #115 decision 7: league points per seat once the meta job wrote them (seats without points are absent). */
  private league: ReadonlyMap<SeatId, number> | null = null;
  /** З7: why a seat earned no league points, when another human played the match. */
  private leagueSkips: ReadonlyMap<SeatId, LeagueSkipWhy> = new Map();
  /** g6 G3-H1: the match's rewards per seat, from the same read as the league points. */
  private rewards: ReadonlyMap<
    SeatId,
    { readonly xp: number; readonly level: number | null; readonly unlocked: readonly string[] }
  > = new Map();
  /** З910: the field achievements the match unlocked, by seat. */
  private fieldRewards: ReadonlyMap<SeatId, readonly string[]> = new Map();
  /** Retention audit r3 M1 (З269): seats whose match gave no XP because a bot played over half of their turns. */
  private xpByBot: ReadonlySet<SeatId> = new Set();
  /** D9: «Роль: +N» of the results, by seat; null until the match ends. */
  private roleGain: readonly number[] | null = null;
  private leagueWake: Delayed | null = null;
  /** Set by onDispose: a league read still in flight then asks no more. */
  private disposed = false;
  /** #237 decision 7 (D208): the host pressed start while members pay; `heldSlots` hold it. */
  private heldStart = false;
  /** The host who pressed the held start, and when the hold ends at the latest (2 min after the press, D208). */
  private heldHost: number | null = null;
  private heldUntil = 0;
  /** Slot → the checkout that held the start; released at its end only if that checkout is still open. */
  private readonly heldSlots = new Map<number, string>();
  private payingWake: Delayed | null = null;
  /** D275: users the host removed from this waiting room; their code joins are refused (scenario audit r1 M-7). */
  private readonly kickedUsers = new Set<string>();
  /** Before the start: a dropped member turns away after the match window (its seat stays held for the lobby window). */
  private readonly awayWakes = new Map<number, Delayed>();
  private payingOff: (() => void) | null = null;
  /** The last `paying` broadcast, so an unchanged list is not sent again. */
  private payingSent = JSON.stringify({ type: 'paying', slots: [], startInMs: null });
  /** The rematch room being created: the results room waits for it before it closes. */
  private rematchStarting: Promise<void> | null = null;
  /**
   * Network audit r2 N6: when each seat of the started match lost its socket (absent = connected). A seat that
   * dropped is still at the table of the rematch vote for one reconnect window (r6 H1: voted or not).
   */
  private readonly seatDroppedAt = new Map<SeatId, number>();
  /** Network audit r5 H1: seats that left the results screen on purpose (to the hub): their vote no longer counts. */
  private readonly rematchQuit = new Set<SeatId>();
  /** Network audit r5 H2: when the results screen opened (the first vote's window, before any failed rematch). */
  private resultsOpenedAt: number | null = null;
  /** Network audit r2 N6: the rematch room and the slots that go there; a member who comes back later is told. */
  private rematchRoomFor: { readonly roomId: string; readonly slots: ReadonlySet<number> } | null =
    null;
  /** C14, D243: the «play on against the bot» offer goes once per match; its seat gets it again on a rejoin. */
  private playOnOffered = false;
  private playOnSeat: SeatId | null = null;
  /** Seats whose member left the match on purpose (consented leave) after the start (D243). */
  private readonly leftSeats = new Set<SeatId>();
  /** Scenario audit r4 group 2 M-2: seats out of the game (surrendered, bankrupt) whose member went to the hub. */
  private readonly wentHome = new Set<SeatId>();
  /** D158, scenario audit r2 group 2 M-3: the last journal seq before each leave, for the meta step. */
  private readonly leftAt = new Map<SeatId, number>();
  /** Group 3 H1: the seat's substituted-turn count when its last socket dropped, for «бот зіграв за тебе». */
  private readonly droppedAtTurns = new Map<SeatId, number>();
  /** #95 «Перша гра»: 4 seats with 3 easy bots, 20 min, no human timers, the Builder given, starts on join. */
  private preset = false;
  /**
   * Spec §25 З950: a challenge. Its match lives in this process only: no journal, statistics, awards, league, ledger or
   * product events, no rematch; it closes when its person leaves.
   */
  private challenge: Challenge | null = null;
  /** The server fixed this solo room and started it on join: no code, no guests, no settings, nobody watches. */
  private get fixedRoom(): boolean {
    return this.preset || this.challenge !== null;
  }
  /** Spec §25 З5: a newcomer's solo match without the preset; its easy bots play as in «Перша гра». */
  private newcomerBots = false;
  /** #96: ledger hints of the match, the state they last saw, the people's «Підказки» by lobby slot. */
  private hints: RoomHints | null = null;
  private hintsSeen: MatchState | null = null;
  /** D231: the trade cooldown and the «same offer» block, checked here because the engine knows no time. */
  private tradeGate: TradeGate | null = null;
  /** Issue 100 `trade_result`: the open offers and the last L04 buttons of this match. */
  private tradeResults: TradeResults | null = null;
  private readonly hintPrefs = new Map<number, boolean>();
  /** Spec §25 З901: the character of each expert bot; empty at the other levels. */
  private botStyles: ReadonlyMap<SeatId, BotStyle> = new Map();
  private hintBots: { readonly level: BotLevel; readonly seats: ReadonlySet<SeatId> } | null = null;
  /** Journal entries up to this seq are queued for writing. */
  private queuedSeq = 0;
  private wake: Delayed | null = null;
  /** Group 3 M1: the last event batches of the match, for the journal of one who (re)joins (`history`). */
  private recent: EventBatch[] = [];
  /** Group 3 M1: a restored match rebuilds `recent` from its journal when someone first needs it, not at restore. */
  private recentFromJournal = false;
  /** After a timer action the engine refused (a room bug): no timer fires again before this. */
  private timersRetryAt = 0;
  /** Every session bound to a member, dropped ones in their reconnection window included. */
  private readonly slotBySession = new Map<string, number>();
  /** Reconnection windows of dropped sessions, so a superseded one can be ended at once. */
  private readonly reconnections = new Map<string, Deferred<Client>>();
  /** Sessions watching the match (spectator projection). */
  private readonly spectators = new Set<string>();
  /** З930: the user behind each watching session and the last `watchSeats` it got. */
  private readonly watchers = new Map<string, { readonly userId: string; seats: string }>();
  /** З930: the host lets friends watch. Never stored: a restart, a rematch and a new host start from «off». */
  private watchAllowed = false;
  /** З930: the slot of the host who may switch it in the match; null after a restart or once they left. */
  private watchHost: number | null = null;
  /** З930: moves with everything a running access check depends on, so a stale answer is asked again. */
  private watchEpoch = 0;
  private watchWake: Delayed | null = null;
  private watchCheck: Promise<void> | null = null;
  private watchAgain = false;
  /** Per member slot, so a reconnect does not refill it. */
  private readonly buckets = new Map<number, TokenBucket>();
  private readonly spectatorBuckets = new Map<string, TokenBucket>();
  /** #101 decision 2: when each member slot's last reaction was accepted. */
  private readonly lastReactionAt = new Map<number, number>();
  /** #74: how the match ended, counted once in `matches_finished_total`. */
  private endedBy: 'normal' | 'no_humans' = 'normal';
  private finishCounted = false;

  override async onCreate(options: unknown): Promise<void> {
    const restore = RestoreOptions.safeParse(options);
    if (restore.success) {
      const rec = pendingRestores.get(restore.data.restore);
      if (rec === undefined) throw new ServerError(400, 'invalid create options');
      pendingRestores.delete(restore.data.restore);
      this.restoreMatch(rec);
      void this.loadPeople();
      MatchRoom.live.add(this);
      this.onMessage(HOST_MESSAGE, (client: Client, raw: unknown) => this.onHost(client, raw));
      this.onMessage(ACTION_MESSAGE, (client: Client, raw: unknown) => this.onAction(client, raw));
      this.onMessage(SEAT_MESSAGE, (client: Client, raw: unknown) => this.onSeat(client, raw));
      this.onMessage(REMATCH_MESSAGE, (client: Client, raw: unknown) =>
        this.onRematch(client, raw),
      );
      this.onMessage(REACT_MESSAGE, (client: Client, raw: unknown) => this.onReact(client, raw));
      return;
    }
    if (MatchRoom.draining || MatchRoom.deployDraining) {
      throw new ServerError(503, 'server shutting down');
    }
    const rematch = RematchOptions.safeParse(options);
    if (rematch.success) {
      const pending = pendingRematches.get(rematch.data.rematch);
      if (pending === undefined) throw new ServerError(400, 'invalid create options');
      pendingRematches.delete(rematch.data.rematch);
      this.isRematch = true;
      await this.createRematch(pending);
      return;
    }
    const create = parseCreate(options);
    if (create === null) throw new ServerError(400, 'invalid create options');
    if (create.protocolVersion !== PROTOCOL_VERSION) throw versionMismatch();
    const persistence = MatchRoom.persistence;
    // D91, D123: while saving lags or the storage is down, running matches go on but new ones don't start.
    if (persistence !== null && !persistence.health.canStartMatches(MatchRoom.now())) {
      throw new ServerError(503, 'storage unavailable');
    }
    // roomId = matchId (ADR 0006 §1): clients find the match again with joinById.
    this.roomId = randomUUID();
    // #95 decision 1: the preset fixes the room; the client's seats and timing do not count.
    this.preset = create.preset === 'firstGame';
    const { challenge, ...asked } = create;
    this.challenge = challenge;
    const room = this.preset ? FIRST_GAME : asked;
    this.maxClients = roomPlaces(room.seats);
    this.lobby = new Lobby(room.seats);
    this.settings = new RoomSettingsModel(room.seats, room);
    // Fixed whatever the person's history: «Без таймерів» and the learning values (D143).
    if (this.preset) this.settings.apply({ noTimers: true, learningPace: true }, 1);
    if (this.challenge !== null) this.settings.apply({ ...CHALLENGE_ROOM, learningPace: false }, 1);
    this.setup = matchSetup(room.seats, this.preset ? { ...room, ...FIRST_GAME_PACE } : room);
    // A first game or a challenge is solo: nobody joins it by code.
    this.code = this.fixedRoom ? null : roomCodes.claim();
    if (persistence !== null) {
      try {
        await persistence.store.createWaiting({
          id: this.roomId,
          code: this.code,
          seats: room.seats,
          settings: this.preset
            ? { ...FIRST_GAME, ...FIRST_GAME_PACE, preset: 'firstGame' }
            : challenge !== null
              ? { ...room, challenge: challenge.id }
              : room,
        });
      } catch (e) {
        console.error('storing the new room failed', (e as Error).message);
        if (this.code !== null) roomCodes.release(this.code);
        this.code = null;
        throw new ServerError(503, 'storage unavailable');
      }
    }
    void this.setMetadata({ code: this.code });
    MatchRoom.live.add(this);
    if (!this.fixedRoom)
      this.payingOff = MatchRoom.checkouts.subscribe((userId) => {
        if (!this.lobby.started && this.lobby.slotOfUser(userId) !== null) this.payingChanged();
      });
    this.expiry = this.clock.setTimeout(() => {
      void this.disconnect(ROOM_EXPIRED_CLOSE_CODE);
    }, WAITING_ROOM_TTL_MS);

    this.onMessage(HOST_MESSAGE, (client: Client, raw: unknown) => this.onHost(client, raw));
    this.onMessage(ACTION_MESSAGE, (client: Client, raw: unknown) => this.onAction(client, raw));
    this.onMessage(SEAT_MESSAGE, (client: Client, raw: unknown) => this.onSeat(client, raw));
    this.onMessage(REMATCH_MESSAGE, (client: Client, raw: unknown) => this.onRematch(client, raw));
    this.onMessage(REACT_MESSAGE, (client: Client, raw: unknown) => this.onReact(client, raw));
  }

  /**
   * The rematch room (#93 decision 4): the ready members hold their seats by user (they join with `joinById` and
   * their session), the host first; free seats go to bots; the match starts at once with the same settings.
   */
  private async createRematch(pending: PendingRematch): Promise<void> {
    const health = MatchRoom.persistence?.health;
    // D91, D123: as for any new match, none starts while saving lags or the storage is down.
    if (health !== undefined && !health.canStartMatches(MatchRoom.now())) {
      throw new ServerError(503, 'storage unavailable');
    }
    this.roomId = randomUUID();
    this.aliasScopeSet = pending.aliasScope ?? pending.from;
    this.maxClients = roomPlaces(pending.seats);
    this.lobby = new Lobby(pending.seats);
    const { learningPace, noTimers, ...rest } = pending.settings;
    this.settings = new RoomSettingsModel(pending.seats, rest);
    const people = pending.members.length;
    this.settings.apply(
      {
        ...(learningPace === undefined ? {} : { learningPace }),
        ...(noTimers === true && people === 1 ? { noTimers } : {}),
      },
      people,
    );
    this.setup = matchSetup(pending.seats, this.settings.host(false, people));
    if (pending.skin !== undefined) {
      // The first member hosts the rematch room (slot 0), the same person whose skin it is.
      this.skin = pending.skin;
      this.skinHost = 0;
    }
    for (const m of pending.members) {
      // #111 decision 5: the match starts before anyone joins here, so the seats take the devices they had.
      this.devices.set(m.userId, m.deviceHash ?? null);
      const seat = this.lobby.join({
        id: m.userId,
        finishedMatches: m.finishedMatches,
        botLevel: m.botLevel,
      });
      const member = seat === null ? undefined : this.lobby.member(seat.slot);
      // Away until its socket joins: the start treats it as dropped (#67 30 s, #68 solo pause) until then.
      if (member !== undefined) member.connected = false;
    }
    const persistence = MatchRoom.persistence;
    if (persistence !== null) {
      try {
        await persistence.store.createWaiting({
          id: this.roomId,
          code: null,
          seats: pending.seats,
          settings: { seats: pending.seats, ...pending.settings },
          ...(this.aliasScopeSet === undefined ? {} : { aliasScope: this.aliasScopeSet }),
        });
      } catch (e) {
        console.error('storing the rematch room failed', (e as Error).message);
        throw new ServerError(503, 'storage unavailable');
      }
    }
    void this.setMetadata({ code: null });
    MatchRoom.live.add(this);
    this.creatorJoined = true;
    this.onMessage(HOST_MESSAGE, (client: Client, raw: unknown) => this.onHost(client, raw));
    this.onMessage(ACTION_MESSAGE, (client: Client, raw: unknown) => this.onAction(client, raw));
    this.onMessage(SEAT_MESSAGE, (client: Client, raw: unknown) => this.onSeat(client, raw));
    this.onMessage(REMATCH_MESSAGE, (client: Client, raw: unknown) => this.onRematch(client, raw));
    this.onMessage(REACT_MESSAGE, (client: Client, raw: unknown) => this.onReact(client, raw));
    const host = this.lobby.host;
    const table =
      host === null ? 'WRONG_PHASE' : this.lobby.start(host, MatchRoom.rng, pending.order ?? null);
    if (typeof table === 'string') throw new ServerError(500, 'rematch without players');
    this.begin(table);
  }

  override onJoin(client: Client, options: unknown): void | Promise<void> {
    const req = parseJoin(options);
    if (req.kind === 'rejoin') {
      // D356: the reservation became a socket; it no longer counts.
      this.releaseRejoin(rejoinKey(seatUserOf(client)?.userId ?? null, req.seatToken));
      if (req.invite !== null) this.releaseRejoin(INVITE_KEY);
    }
    if (req.kind === 'spectate') {
      this.releaseRejoin(SPECTATE_KEY);
      if (MatchRoom.watch !== 'open') return this.joinWatcher(client, req.matchId);
    }
    const joining = seatUserOf(client);
    // D353: checked here too, in the room's own process (onAuth may run where the room is not live).
    if (joining?.suspended === true && !this.suspendedMayReturn(joining.userId))
      throw new ServerError(403, 'suspended');
    if (req.kind !== 'spectate') this.notePerson(joining);
    if (req.kind === 'rejoin' && req.invite !== null) {
      const user = seatUserOf(client);
      // A user who already holds a seat here (or an old seat token) rejoins it; the invite stays unused.
      const own = user === null ? null : this.lobby.slotOfUser(user.userId);
      if (
        own === null &&
        (req.seatToken === null || this.lobby.slotOfToken(req.seatToken) === null)
      ) {
        // One join at a time with code joins (#110): two people who block each other cannot slip in together.
        const invite = req.invite;
        const turn = this.codeJoins.then(() => this.joinByInvite(client, req, invite, user));
        this.codeJoins = turn.catch(() => undefined);
        return turn;
      }
    }
    const blocks = MatchRoom.blocks;
    const user = req.kind === 'code' ? seatUserOf(client) : null;
    if (blocks !== null && user !== null && req.kind === 'code') {
      // #110 decision 5: a block with any person in the waiting room either way refuses the join, with the same
      // answer as a gone room, so nobody learns who blocked. Running matches are not affected (no code joins there).
      const turn = this.codeJoins.then(async () => {
        const others = this.lobby
          .list()
          .flatMap((m) => (m.userId === null || m.userId === user.userId ? [] : [m.userId]));
        let blocked: string[];
        try {
          blocked = await blocks.blockedAmong(user.userId, others);
        } catch (e) {
          console.error('block check failed', e);
          throw new ServerError(503, 'storage unavailable');
        }
        if (blocked.length > 0) throw new ServerError(403, 'room unavailable');
        this.joinSeat(client, req);
      });
      this.codeJoins = turn.catch(() => undefined);
      return turn;
    }
    this.joinSeat(client, req);
  }

  /** З930: the message goes only where the server has watching on; «Перша гра» has nobody to show it to. */
  private get watchRules(): WatchRules | null {
    return typeof MatchRoom.watch === 'string' || this.fixedRoom ? null : MatchRoom.watch;
  }

  /** З930: the match is on, its host allows it and the server has the strength for it. */
  private watchable(): boolean {
    return (
      this.watchRules !== null &&
      this.watchAllowed &&
      this.match !== null &&
      this.match.state.status !== 'finished' &&
      !this.shuttingDown &&
      !MatchRoom.loadedTo(WATCH_LOAD_PERCENT)
    );
  }

  /** З930: the people at the table; null when the user of a seat is not known (nobody can vouch for it then). */
  private watchedSeats(): WatchedSeat[] | null {
    const out: WatchedSeat[] = [];
    for (const [i, p] of (this.lobby.startedTable?.participants ?? []).entries()) {
      if (p.kind !== 'human') continue;
      const userId = this.lobby.member(p.slot)?.userId ?? null;
      if (userId === null) return null;
      const seat = i as SeatId;
      out.push({ userId, here: !this.leftSeats.has(seat) && !this.wentHome.has(seat) });
    }
    return out;
  }

  private watcherUsers(): string[] {
    return [...this.watchers.values()].map((w) => w.userId);
  }

  /** З930: watching is open here and there is a place for `userId` (in place of their own older socket, if any). */
  private watcherPlace(userId: string): boolean {
    const others = this.watcherUsers().filter((id) => id !== userId).length;
    const mine = this.watchers.size - others;
    return (
      this.watchable() && others < MAX_SPECTATORS && MatchRoom.watchersHere() - mine < WATCHERS_MAX
    );
  }

  /**
   * З930: the names `userId` may see at this table. Throws one and the same refusal when they may not watch it or
   * there is no place, and 503 when the database cannot say.
   */
  async watcherNames(userId: string): Promise<ReadonlyMap<string, string>> {
    if (!this.watcherPlace(userId)) throw watchRefused();
    const names = await this.askWatch(userId);
    // The match or another watcher may have moved on while the database answered.
    if (names === null || !this.watcherPlace(userId)) throw watchRefused();
    return names;
  }

  /** Asks the rules; again when the table, a friendship or the permission moved meanwhile. */
  private async askWatch(userId: string): Promise<ReadonlyMap<string, string> | null> {
    for (let i = 0; i < 5; i++) {
      const seats = this.watchedSeats();
      const rules = this.watchRules;
      if (seats === null || rules === null || !this.watchAllowed) return null;
      const epoch = this.watchEpoch;
      let names: ReadonlyMap<string, string> | null;
      try {
        names = await rules.access(userId, seats, new Date(MatchRoom.now()));
      } catch (e) {
        console.error('watch check failed', (e as Error).message);
        throw new ServerError(503, 'storage unavailable');
      }
      if (epoch === this.watchEpoch) return names;
    }
    return null;
  }

  private async joinWatcher(client: Client, matchId: string): Promise<void> {
    const userId = seatUserOf(client)?.userId ?? null;
    if (userId === null || matchId !== this.roomId) throw watchRefused();
    const names = await this.watcherNames(userId);
    // Two joins may have been answered together: the place is taken here, with nothing in between.
    if (!this.watcherPlace(userId)) throw watchRefused();
    // One socket per person: a second tab takes over.
    const old = [...this.watchers].flatMap(([id, w]) => (w.userId === userId ? [id] : []));
    this.dropWatchers(old, REPLACED_CLOSE_CODE);
    this.spectators.add(client.sessionId);
    this.watchers.set(client.sessionId, { userId, seats: '' });
    try {
      this.sync(client);
      this.sendWatchSeats(client, names);
    } catch (e) {
      this.dropWatchers([client.sessionId]);
      throw e;
    }
    this.tellWatching();
    this.wakeWatch();
  }

  private sendWatchSeats(client: Client, names: ReadonlyMap<string, string>): void {
    const watcher = this.watchers.get(client.sessionId);
    if (watcher === undefined) return;
    const seats = (this.lobby.startedTable?.participants ?? []).flatMap((p, seat) => {
      if (p.kind !== 'human') return [];
      const userId = this.lobby.member(p.slot)?.userId ?? null;
      const nick = userId === null ? null : (names.get(userId) ?? null);
      return [{ seat: seat as SeatId, slot: p.slot, nick }];
    });
    const key = JSON.stringify(seats);
    if (watcher.seats === key) return;
    watcher.seats = key;
    send(client, { type: 'watchSeats', seats });
  }

  /** Ends watching for these sessions at once: nothing more is sent to them, then their sockets close. */
  private dropWatchers(
    sessions: readonly string[] = [...this.watchers.keys()],
    code: number = WATCH_ENDED_CLOSE_CODE,
  ): void {
    const gone = sessions.filter((id) => this.watchers.delete(id));
    if (gone.length === 0) return;
    for (const id of gone) {
      this.spectators.delete(id);
      this.spectatorBuckets.delete(id);
    }
    for (const c of [...this.clients]) if (gone.includes(c.sessionId)) c.leave(code);
    this.tellWatching();
  }

  /** З930: who watches may have changed: a friend left, a block, a hidden status, a new person at the table. */
  private recheckWatchers(): Promise<void> {
    this.watchEpoch += 1;
    // One check at a time: whatever changes meanwhile is one more check after it, however many changes there are.
    this.watchAgain = true;
    this.watchCheck ??= this.checkWatchers();
    return this.watchCheck;
  }

  private async checkWatchers(): Promise<void> {
    while (this.watchAgain) {
      this.watchAgain = false;
      await this.checkWatchersOnce();
    }
    // Together with the last look at `watchAgain`: a change after it starts a check of its own.
    this.watchCheck = null;
  }

  private async checkWatchersOnce(): Promise<void> {
    if (this.watchers.size === 0) return;
    const here = new Set([...this.clients].map((c) => c.sessionId));
    // Whatever has no socket any more has nothing to watch with.
    this.dropWatchers([...this.watchers.keys()].filter((id) => !here.has(id)));
    if (MatchRoom.full()) return this.dropWatchers();
    await Promise.all(
      [...this.watchers].map(async ([id, w]) => {
        // No answer is a «no»: watching never goes on unchecked.
        const names = await this.askWatch(w.userId).catch(() => null);
        if (names === null) return this.dropWatchers([id]);
        const client = this.clients.find((c) => c.sessionId === id);
        if (client !== undefined) this.sendWatchSeats(client, names);
      }),
    );
  }

  private wakeWatch(): void {
    if (this.watchWake !== null || this.disposed) return;
    this.watchWake = this.clock.setTimeout(() => {
      this.watchWake = null;
      if (this.watchers.size === 0) return;
      void this.recheckWatchers().then(() => this.wakeWatch());
    }, MatchRoom.watchRecheckMs * MatchRoom.timeScale);
  }

  /** The member who may let friends watch: the waiting room's host, then the host who started the match. */
  private watchOwner(): number | null {
    return this.lobby.started ? this.watchHost : this.lobby.host;
  }

  private setWatch(allowed: boolean): void {
    if (this.watchAllowed === allowed) return;
    this.watchAllowed = allowed;
    this.watchEpoch += 1;
    if (!allowed) this.dropWatchers();
    this.tellWatching();
  }

  private sendWatching(client: Client): void {
    const slot = this.slotBySession.get(client.sessionId);
    if (slot === undefined || this.watchRules === null) return;
    send(client, {
      type: 'watching',
      allowed: this.watchAllowed,
      count: this.watchers.size,
      mine: slot === this.watchOwner() && this.match?.state.status !== 'finished',
    });
  }

  private tellWatching(): void {
    for (const c of this.clients) this.sendWatching(c);
  }

  private joinSeat(client: Client, req: JoinRequest): void {
    if (req.kind === 'spectate') {
      if (req.matchId !== this.roomId || this.match === null)
        throw new ServerError(404, 'no match');
      if (this.spectators.size >= MAX_SPECTATORS) throw new ServerError(403, 'too many spectators');
      this.spectators.add(client.sessionId);
      try {
        this.sync(client);
      } catch (e) {
        // A failed join gets no onLeave: free the place here.
        this.spectators.delete(client.sessionId);
        throw e;
      }
      return;
    }
    const user = seatUserOf(client);
    if (req.kind === 'rejoin') {
      if (req.matchId !== this.roomId) throw new ServerError(400, 'wrong match');
      const slot = this.rejoinSlot(user, req.seatToken);
      if (req.hints !== null) this.setHintPref(slot, req.hints);
      this.bind(client, slot);
      metrics.reconnects.inc('rejoin');
      this.sync(client);
      this.tellBotPlayed(client, slot);
      if (!this.lobby.started) this.broadcastLobby();
      return;
    }
    if (req.kind === 'create') {
      // Only the creator joins with create options; anyone else needs the code.
      if (this.creatorJoined) throw new ServerError(400, 'invalid join options');
      this.creatorJoined = true;
    } else if (this.lobby.started || req.code !== this.code) {
      throw new ServerError(404, 'no room with this code');
    } else if (
      MatchRoom.draining ||
      (MatchRoom.persistence !== null &&
        !MatchRoom.persistence.health.canStartMatches(MatchRoom.now()))
    ) {
      throw new ServerError(503, 'storage unavailable');
    }
    // D275: the host removed this user; the code does not bring them back (scenario audit r1 M-7).
    if (user !== null && this.kickedUsers.has(user.userId)) throw new ServerError(403, 'kicked');
    const mine = user === null ? null : this.lobby.slotOfUser(user.userId);
    if (mine !== null) {
      // The same user from another socket (a second tab): one seat per user, the newest socket wins (ADR 0006 §2).
      const seatToken = this.lobby.reissue(mine);
      if (seatToken === null) throw new ServerError(500, 'lost seat');
      this.hintPrefs.set(mine, req.hints);
      this.bind(client, mine);
      send(client, { type: 'joined', matchId: this.roomId, slot: mine, seatToken });
      this.sync(client);
      return;
    }
    const seat = this.lobby.join(
      user === null
        ? null
        : {
            id: user.userId,
            finishedMatches: user.finishedMatches,
            botLevel: user.botLevel ?? null,
          },
    );
    // Scenario audit r3 g1 M-3: below five seats the host can add one (З111), so the refused person is told whom to ask.
    if (seat === null) {
      // Scenario audit r5 group 1 L-1 (spec §25 З446): the host hears that someone could not get in (D148 notice).
      this.notifyHostCannotJoin();
      throw new ServerError(
        403,
        this.lobby.seats < MAX_ROOM_SEATS ? 'room is full, host can add a seat' : 'room is full',
      );
    }
    if (req.kind === 'code') this.viaCode.add(seat.slot);
    else this.viaCode.delete(seat.slot);
    this.hintPrefs.set(seat.slot, req.hints);
    this.slotBySession.set(client.sessionId, seat.slot);
    send(client, {
      type: 'joined',
      matchId: this.roomId,
      slot: seat.slot,
      seatToken: seat.seatToken,
    });
    this.broadcastLobby();
    // #117: after the lobby, which may have taken a trial skin back.
    send(client, { type: 'roomSkin', skin: this.skin });
    // #237: the others learn that a newcomer is in a checkout.
    this.payingChanged();
    // #95: «Перша гра» in one tap: the match starts as soon as its only person is in (guarded like the host start).
    if (this.fixedRoom && req.kind === 'create') {
      try {
        this.start(client, seat.slot);
      } catch (e) {
        console.error('first game start failed', e);
        reportError('start', e);
        send(client, { type: 'rejected', clientActionId: null, code: 'INTERNAL_ERROR' });
      }
    }
  }

  /**
   * #99 «Покликати друга» (decisions 4–5): a signed-in user without a seat here opens a `call_friend` invite. The room
   * checks the match, a block with any person in it (#110, the same answer as a gone room), then uses the invite up
   * and gives its bot seat to the user. Refusals: 403 `invite unavailable` (unknown, used, expired, past half of the clock).
   */
  private async joinByInvite(
    client: Client,
    req: Extract<JoinRequest, { kind: 'rejoin' }>,
    inviteId: string,
    user: SeatUser | null,
  ): Promise<void> {
    const invites = MatchRoom.invites;
    if (req.matchId !== this.roomId) throw new ServerError(400, 'wrong match');
    if (invites === null || (MatchRoom.auth !== null && user === null))
      throw new ServerError(403, 'invite unavailable');
    const open = (): boolean => this.callFriendOpen();
    if (!open()) throw new ServerError(403, 'invite unavailable');
    const blocks = MatchRoom.blocks;
    if (blocks !== null && user !== null) {
      const others = this.lobby
        .list()
        .flatMap((m) => (m.userId === null || m.userId === user.userId ? [] : [m.userId]));
      let blocked: string[];
      try {
        blocked = others.length === 0 ? [] : await blocks.blockedAmong(user.userId, others);
      } catch (e) {
        console.error('block check failed', e);
        throw new ServerError(503, 'storage unavailable');
      }
      if (blocked.length > 0) throw new ServerError(403, 'room unavailable');
    }
    let seat: number | null;
    try {
      seat = await invites.claim(inviteId, this.roomId, new Date(MatchRoom.now()));
    } catch (e) {
      console.error('invite claim failed', (e as Error).message);
      throw new ServerError(503, 'storage unavailable');
    }
    // Checked again after the awaits: another friend, the round or the user's own seat may have moved meanwhile.
    if (seat === null || (user !== null && this.lobby.slotOfUser(user.userId) !== null))
      throw new ServerError(403, 'invite unavailable');
    if (!this.canCallFriend(seat)) throw new ServerError(403, 'invite unavailable');
    this.takeFriendSeat(client, seat as SeatId, user, req.hints ?? true);
    if (user !== null) this.friendFirstRolls.set(seat as SeatId, { userId: user.userId, inviteId });
  }

  /** The friend plays `seat` from now: the bot goes quiet, the seat is a person's (#67 rules), the step ×2 (D65). */
  private takeFriendSeat(
    client: Client,
    seat: SeatId,
    user: SeatUser | null,
    hints: boolean,
  ): void {
    const match = this.match;
    const timers = this.timers;
    if (match === null || timers === null) throw new ServerError(403, 'invite unavailable');
    const now = MatchRoom.now();
    const taken = this.lobby.takeBotSeat(
      seat,
      user === null
        ? null
        : {
            id: user.userId,
            finishedMatches: user.finishedMatches,
            botLevel: user.botLevel ?? null,
          },
    );
    if (taken === null) throw new ServerError(403, 'invite unavailable');
    // Charged up to now under the old seats, then the seat changes hands.
    timers.sync(match.state, now);
    this.bots?.release(seat);
    // Spec §25 З5: with a friend the first game's bots end (the stored flag is read with one person only).
    this.newcomerBots = false;
    this.seatPresence?.addHuman(seat, now);
    const humans = this.humanSeats();
    timers.setPeople(humans);
    // Spec §25 З101: «Без таймерів» is for one person; with a friend the ordinary timers run from now on.
    timers.timersOn(now);
    timers.doubleSteps(seat);
    if (this.hintBots !== null) {
      const seats = new Set(this.hintBots.seats);
      seats.delete(seat);
      this.hintBots = { ...this.hintBots, seats };
    }
    // #68: a match with two people is no solo match: a running solo pause ends here. З401: the room keeps a pause for
    // the last person at the table, with the totals so far and without the «Без таймерів» idle pause. A room that
    // already had people keeps its own: the friend now at the table ends it (syncPause below).
    const solo = this.solo;
    this.solo = null;
    if (solo !== null)
      this.lonePause = new SoloPause(false, {
        pauseMsTotal: solo.pausedMs(now),
        pauseStartedAt: null,
      });
    if (solo?.paused === true) {
      timers.stand(false, now);
      this.saveSolo(false);
      if (this.writer?.paused !== true) this.notifyAll({ kind: 'resumed' });
    }
    const member = this.lobby.member(taken.slot);
    this.writer?.seatTaken({
      seat,
      userId: member?.userId ?? null,
      tokenHash: member?.tokenHash ?? '',
      joinedSeq: match.state.seq,
    });
    this.hintPrefs.set(taken.slot, hints);
    this.bind(client, taken.slot);
    metrics.reconnects.inc('rejoin');
    send(client, {
      type: 'joined',
      matchId: this.roomId,
      slot: taken.slot,
      seatToken: taken.seatToken,
    });
    this.sync(client);
    // З930: the watchers must fit the new person at the table too.
    void this.recheckWatchers();
    send(client, {
      type: 'notice',
      seq: match.state.seq,
      notice: { kind: 'calledIn', turns: FRIEND_DOUBLE_TURNS },
    });
    // Everyone sees the seat played by a person now; due steps run with the new seats.
    timers.sync(match.state, now);
    this.bots?.sync(match.state, now, timers.botsMayActAt);
    // З405: the friend at the table ends a pause (somebody is connected now).
    this.syncPause();
    this.presenceChanged();
    this.scheduleWake();
  }

  override async onDrop(client: Client): Promise<void> {
    const slot = this.slotBySession.get(client.sessionId);
    if (slot === undefined) return;
    this.setConnected(slot, false);
    if (!this.lobby.started) {
      this.awayWakes.get(slot)?.clear();
      this.awayWakes.set(
        slot,
        this.clock.setTimeout(() => this.markAway(slot), MatchRoom.reconnectWindowSec * 1000),
      );
    }
    const window = this.allowReconnection(
      client,
      this.lobby.started ? MatchRoom.reconnectWindowSec : MatchRoom.lobbyReconnectWindowSec,
    );
    this.reconnections.set(client.sessionId, window);
    try {
      await window;
    } catch {
      // Window passed or superseded: onLeave follows.
    } finally {
      this.reconnections.delete(client.sessionId);
    }
  }

  override onReconnect(client: Client): void {
    const slot = this.slotBySession.get(client.sessionId);
    // Superseded or kicked while it was away.
    if (slot === undefined || this.lobby.member(slot) === undefined) {
      this.slotBySession.delete(client.sessionId);
      client.leave(REPLACED_CLOSE_CODE);
      return;
    }
    this.setConnected(slot, true);
    metrics.reconnects.inc('sdk');
    this.sync(client);
    this.tellBotPlayed(client, slot);
  }

  /**
   * Scenario audit group 3 H1: after the welcome of a seat that came back, how many of its turns the substitute played
   * while it was away (nothing when it played none). Once per drop.
   */
  private tellBotPlayed(client: Client, slot: number): void {
    const seat = this.lobby.seatOf(slot);
    const match = this.match;
    if (seat === null || match === null || this.seatPresence === null) return;
    const before = this.droppedAtTurns.get(seat);
    if (before === undefined) return;
    this.droppedAtTurns.delete(seat);
    const turns = Math.min(999, this.seatPresence.substitutedTurns(seat) - before);
    if (turns < 1 || match.state.status === 'finished') return;
    send(client, { type: 'notice', seq: match.state.seq, notice: { kind: 'botPlayed', turns } });
  }

  override onLeave(client: Client, code?: number): void {
    this.spectators.delete(client.sessionId);
    if (this.watchers.delete(client.sessionId)) this.tellWatching();
    this.spectatorBuckets.delete(client.sessionId);
    const slot = this.slotBySession.get(client.sessionId);
    this.slotBySession.delete(client.sessionId);
    // A replaced or kicked socket was unbound before it closed.
    if (slot === undefined) {
      // З930: the last one out may have been a watcher.
      this.closeEmptyResults();
      return;
    }
    this.awayWakes.get(slot)?.clear();
    this.awayWakes.delete(slot);
    // D243: «Вийти» closes the socket on purpose (Colyseus CONSENTED); a dropped one went through onDrop.
    const seat = this.lobby.started ? this.lobby.seatOf(slot) : null;
    // M-3 review: only a seat still in the game leaves it; one that surrendered or went bankrupt and then goes
    // home keeps its exit (D176) and its place, here and on the results.
    const state = this.match?.state;
    const inGame =
      state === undefined || state.seats.find((x) => x.seat === seat)?.status === 'active';
    if (code === CloseCode.CONSENTED && seat !== null && state?.status !== 'finished' && inGame) {
      this.leftSeats.add(seat);
      if (state !== undefined) this.leftAt.set(seat, state.seq);
      this.saveLeft();
    }
    if (code === CloseCode.CONSENTED && seat !== null && !inGame) this.wentHome.add(seat);
    if (code === CloseCode.CONSENTED && seat !== null) {
      // З930: the host who left takes the permission along; without a friend at the table nobody watches either.
      if (slot === this.watchHost) {
        this.watchHost = null;
        this.setWatch(false);
      }
      void this.recheckWatchers();
    }
    // З950: a challenge its person left is over; it frees its place on the server at once.
    if (code === CloseCode.CONSENTED && seat !== null && this.challenge !== null) {
      MatchRoom.noteEnded(this.roomId);
      void this.disconnect();
      return;
    }
    // A closed tab after the start: the seat is disconnected for the substitute and the budget (#67).
    if (this.lobby.started) this.setConnected(slot, false);
    // Network audit r2 N6: a member who left on purpose (to the hub) is not waited for by the rematch vote.
    if (code === CloseCode.CONSENTED && seat !== null) {
      this.seatDroppedAt.delete(seat);
      // Network audit r5 H1: «На головну» withdraws a vote that was given; a drop or a closed tab does not.
      if (state?.status === 'finished') this.rematchQuit.add(seat);
      if (this.rematch !== null && !this.rematch.done) {
        this.broadcastRematch();
        this.rematchStep();
      }
    }
    this.lobby.leave(slot);
    this.closeEmptyResults();
    if (seat !== null && this.leftSeats.has(seat)) this.maybeOfferPlayOn();
    if (!this.lobby.started) {
      this.broadcastLobby();
      this.payingChanged();
    }
  }

  override async onDispose(): Promise<void> {
    MatchRoom.live.delete(this);
    // Backlog C15, D08 (З459): a rejoin of this match from now on hears that it is over.
    if (this.match?.state.status === 'finished') MatchRoom.noteEnded(this.roomId);
    // З512: a waiting room closed here is not one lost with a crash.
    if (this.match === null) MatchRoom.noteLobbyClosed(this.roomId);
    this.emptyWake?.clear();
    this.emptyWake = null;
    this.stopPaying();
    this.rematchWake?.clear();
    this.rematchWake = null;
    this.disposed = true;
    this.watchWake?.clear();
    this.watchWake = null;
    this.leagueWake?.clear();
    this.leagueWake = null;
    if (this.code !== null) roomCodes.release(this.code);
    this.code = null;
    const writer = this.writer;
    const ledger = this.hints?.flush() ?? Promise.resolve();
    if (writer !== null) {
      // Give the queue a moment to land (a graceful shutdown); a storage outage does not hold the process.
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        Promise.all([writer.flush(), ledger]),
        new Promise((r) => {
          timer = setTimeout(r, 5000);
        }),
      ]);
      clearTimeout(timer);
      if (writer.pending) MatchRoom.keepWriting(this.roomId, writer);
      else writer.stop();
    } else if (
      (this.match === null || this.challenge !== null) &&
      MatchRoom.persistence !== null &&
      STORED_ID.test(this.roomId)
    ) {
      // A waiting room that never started, or a challenge (З950: never written as a match): its routing row ends (and frees its code in the DB). A room refused in
      // onCreate (drain) kept Colyseus's short id and has no row (network audit r1 L5: a log line per refusal).
      await MatchRoom.persistence.store
        .abandon(this.roomId, new Date(MatchRoom.now()))
        .catch((e: unknown) => console.error('abandoning the room failed', (e as Error).message));
    }
  }

  private onHost(client: Client, raw: unknown): void {
    const slot = this.slotBySession.get(client.sessionId);
    // D83: the same token bucket as actions; spectators and unbound sockets are dropped silently when over it.
    let bucket =
      slot === undefined ? this.spectatorBuckets.get(client.sessionId) : this.buckets.get(slot);
    if (bucket === undefined) {
      bucket = new TokenBucket(MatchRoom.now());
      if (slot === undefined) this.spectatorBuckets.set(client.sessionId, bucket);
      else this.buckets.set(slot, bucket);
    }
    if (!bucket.take(MatchRoom.now())) {
      if (slot === undefined) return;
      metrics.rateLimited.inc('room');
      send(client, { type: 'rejected', clientActionId: null, code: 'RATE_LIMITED' });
      return;
    }
    const parsed = HostCommand.safeParse(raw);
    if (slot === undefined || !parsed.success) {
      send(client, { type: 'rejected', clientActionId: null, code: 'INVALID_MESSAGE' });
      return;
    }
    if (parsed.data.type === 'settings') {
      // D86, #68: only the host, only before the start; bounds were checked by the schema.
      const people = this.lobby.list().length;
      const before = this.settings.intentKey();
      const refusal = this.lobby.started
        ? 'WRONG_PHASE'
        : slot !== this.lobby.host
          ? 'NOT_HOST'
          : this.settings.apply(parsed.data.settings, people);
      if (refusal !== null) {
        send(client, { type: 'rejected', clientActionId: null, code: refusal });
        return;
      }
      // Nothing changed: the others need no new lobby.
      if (this.settings.intentKey() !== before) this.broadcastLobby();
      return;
    }
    if (parsed.data.type === 'seats') {
      // Scenario audit r2 group 1 M-4 (З111): a fifth friend fits without a new room. «Перша гра» keeps its 4.
      const seats = parsed.data.seats;
      const refusal = this.fixedRoom ? 'WRONG_PHASE' : this.lobby.resize(slot, seats);
      if (refusal !== null) {
        send(client, { type: 'rejected', clientActionId: null, code: refusal });
        return;
      }
      this.settings.resize(seats);
      this.maxClients = roomPlaces(seats);
      this.broadcastLobby();
      return;
    }
    if (parsed.data.type === 'watch') {
      // З930: also during the match; the room answers with `watching`.
      const refusal: RejectionCode | null =
        this.watchRules === null
          ? 'INVALID_MESSAGE'
          : slot !== this.watchOwner()
            ? 'NOT_HOST'
            : this.match?.state.status === 'finished'
              ? 'WRONG_PHASE'
              : null;
      if (refusal !== null) {
        send(client, { type: 'rejected', clientActionId: null, code: refusal });
        return;
      }
      if (!this.lobby.started) this.watchHost = slot;
      this.setWatch(parsed.data.allowed);
      return;
    }
    if (parsed.data.type === 'skin') {
      void this.onSkin(client, slot, parsed.data.skin, parsed.data.trial);
      return;
    }
    if (parsed.data.type === 'kick') {
      const target = parsed.data.slot;
      const kickedUser = this.lobby.member(target)?.userId ?? null;
      const refusal = this.lobby.kick(slot, target);
      if (refusal !== null) {
        const code = refusal === 'NO_SUCH_MEMBER' ? 'INVALID_MESSAGE' : refusal;
        send(client, { type: 'rejected', clientActionId: null, code });
        return;
      }
      if (kickedUser !== null) this.kickedUsers.add(kickedUser);
      this.unbindSlot(target, null, KICKED_CLOSE_CODE);
      this.broadcastLobby();
      this.payingChanged();
      return;
    }
    try {
      this.start(client, slot);
    } catch (e) {
      console.error('start failed', e);
      reportError('start', e);
      send(client, { type: 'rejected', clientActionId: null, code: 'INTERNAL_ERROR' });
    }
  }

  /**
   * #117 decision 5, #119 decision 6: the host gives the room a board skin they own, or with a trial token one they
   * do not own while they are alone in the room (solo with bots, D208). Never throws.
   */
  private async onSkin(
    client: Client,
    slot: number,
    skin: string,
    trial: string | undefined,
  ): Promise<void> {
    const reject = (code: RejectionCode): void =>
      send(client, { type: 'rejected', clientActionId: null, code });
    try {
      if (this.lobby.started) return reject('WRONG_PHASE');
      if (slot !== this.lobby.host) return reject('NOT_HOST');
      // «Перша гра» keeps its fixed room; a trial is for a solo room only.
      if (this.fixedRoom || (trial !== undefined && this.lobby.list().length !== 1))
        return reject('INVALID_MESSAGE');
      if (this.skinChecking) return reject('RATE_LIMITED');
      const userId = this.lobby.member(slot)?.userId ?? null;
      this.skinChecking = true;
      let check: RoomSkinCheck;
      try {
        check = await MatchRoom.skins.check(userId, skin, trial, new Date(MatchRoom.now()));
      } finally {
        this.skinChecking = false;
      }
      // The room may have moved on while the DB answered.
      if (this.lobby.started) return reject('WRONG_PHASE');
      if (slot !== this.lobby.host || this.slotBySession.get(client.sessionId) !== slot)
        return reject('NOT_HOST');
      if (check === 'refused' || (check === 'trial' && this.lobby.list().length !== 1))
        return reject('INVALID_MESSAGE');
      this.setSkin(skin, check === 'trial', slot);
    } catch (e) {
      console.error('room skin failed', (e as Error).message);
      reportError('room skin', e);
      reject('INTERNAL_ERROR');
    }
  }

  private setSkin(skin: string, trial: boolean, by: number | null): void {
    this.skinTrial = trial;
    this.skinHost = skin === ROOM_SKIN ? null : by;
    if (skin === this.skin) return;
    this.skin = skin;
    for (const c of this.clients) send(c, { type: 'roomSkin', skin });
  }

  /** The skin was the host's: a new host, or a second person in a trial room, gets the default back. */
  private skinLapse(): void {
    if (this.skin === ROOM_SKIN || this.lobby.started) return;
    if (this.lobby.host !== this.skinHost || (this.skinTrial && this.lobby.list().length !== 1))
      this.setSkin(ROOM_SKIN, false, null);
  }

  /** #127: one move sends each client up to seven messages; batched, they leave in one socket write. */
  private onAction(client: Client, raw: unknown): void {
    this.batchMessages(() => this.takeAction(client, raw));
  }

  /**
   * ADR 0003 §3, spec §16 D83: token bucket → frame size → Zod → seat → engine (with the room's randomness) →
   * journal. Never throws out: any error is a rejection and the action is not applied.
   */
  private takeAction(client: Client, raw: unknown): void {
    const receivedAt = performance.now();
    const id = ClientActionId.safeParse(
      (raw as { clientActionId?: unknown } | null)?.clientActionId,
    );
    const clientActionId = id.success ? id.data : null;
    const reject = (code: RejectionCode): void =>
      send(client, { type: 'rejected', clientActionId, code });
    try {
      if (this.spectators.has(client.sessionId)) {
        // A spectator holds no seat; its bucket only keeps it from flooding rejections.
        let bucket = this.spectatorBuckets.get(client.sessionId);
        if (bucket === undefined) {
          bucket = new TokenBucket(MatchRoom.now());
          this.spectatorBuckets.set(client.sessionId, bucket);
        }
        return bucket.take(MatchRoom.now()) ? reject('NOT_YOUR_SEAT') : undefined;
      }
      const slot = this.slotBySession.get(client.sessionId);
      if (this.match === null || slot === undefined) return reject('WRONG_PHASE');
      // D91, D123: the match stands while it cannot be saved (or while it is being handed over, #64).
      if (this.writer?.paused === true || this.shuttingDown) return reject('STORAGE_PAUSED');
      // #68: an action comes from a visible tab: a solo pause ends first and the idle count starts again. З405: in a
      // room with people an action of a person at the table shows its tab is visible now.
      const actor = this.lobby.seatOf(slot);
      if (this.solo !== null && actor !== null)
        this.soloChanged(this.solo.activity(MatchRoom.now()));
      else if (actor !== null && this.atTable().includes(actor)) {
        this.tabHidden.delete(actor);
        this.syncPause();
      }
      // D85: an action counts only if it came before the deadline; a passed deadline is applied first.
      this.fireDue();
      let bucket = this.buckets.get(slot);
      if (bucket === undefined) {
        bucket = new TokenBucket(MatchRoom.now());
        this.buckets.set(slot, bucket);
      }
      if (!bucket.take(MatchRoom.now())) {
        metrics.rateLimited.inc('room');
        return reject('RATE_LIMITED');
      }
      if (jsonBytes(raw) > MAX_FRAME_BYTES) return reject('FRAME_TOO_LARGE');
      const parsed = ActionEnvelope.safeParse(raw);
      if (!parsed.success) return reject('INVALID_MESSAGE');
      const env = parsed.data;
      if (this.lobby.seatOf(slot) !== env.seatId) return reject('NOT_YOUR_SEAT');
      const before = this.match.state;
      if (
        !this.match.answered(env.seatId, env.clientActionId) &&
        this.tradeGate?.refuses(before, env.seatId, env.action, MatchRoom.now()) === true
      )
        return reject('TRADE_COOLDOWN');
      const outcome = this.match.submit(env.seatId, env.clientActionId, env.action);
      if (!outcome.ok) return reject(outcome.code);
      // A repeated id answers again without a new state.
      if (outcome.seq > before.seq) {
        // #67 rule 4: any valid action of the player takes the seat back from the substitute.
        this.seatPresence?.playerActed(env.seatId, before);
        this.roomSteps();
        this.seatPresence?.observe(this.match.state, MatchRoom.now());
        const batches = this.match.drainEvents();
        // D267 ✎: the turn's own player answered its turn, so its auto-end window starts now.
        const ownAction = before.turn?.seat === env.seatId && TURN_ANSWERS.has(env.action.type);
        this.afterChange(batches, batches, [], ownAction);
      }
      send(client, { type: 'accepted', clientActionId: env.clientActionId, seq: outcome.seq });
      metrics.actionLatencyMs.observe(performance.now() - receivedAt);
    } catch (e) {
      console.error('action handler failed', e);
      reportError('action handler', e);
      reject('INTERNAL_ERROR');
    }
  }

  /** #67: «Я тут» hands the seat back from the substitute at once; the next decision waits for the player. */
  private onSeat(client: Client, raw: unknown): void {
    const reject = (code: RejectionCode): void =>
      send(client, { type: 'rejected', clientActionId: null, code });
    try {
      const slot = this.slotBySession.get(client.sessionId);
      // Spectators and unbound sockets hold no seat; a bucket per session only keeps them from flooding rejections.
      const key = slot === undefined ? null : slot;
      let bucket =
        key === null ? this.spectatorBuckets.get(client.sessionId) : this.buckets.get(key);
      if (bucket === undefined) {
        bucket = new TokenBucket(MatchRoom.now());
        if (key === null) this.spectatorBuckets.set(client.sessionId, bucket);
        else this.buckets.set(key, bucket);
      }
      if (!bucket.take(MatchRoom.now())) {
        if (key === null) return;
        metrics.rateLimited.inc('room');
        return reject('RATE_LIMITED');
      }
      if (jsonBytes(raw) > MAX_FRAME_BYTES) return reject('FRAME_TOO_LARGE');
      const parsed = SeatCommand.safeParse(raw);
      if (!parsed.success) return reject('INVALID_MESSAGE');
      if (slot === undefined || this.spectators.has(client.sessionId))
        return reject('NOT_YOUR_SEAT');
      const seat = this.lobby.seatOf(slot);
      if (this.match === null || this.seatPresence === null || seat === null)
        return reject('WRONG_PHASE');
      const cmd = parsed.data;
      if (cmd.type === 'a11yTempo') {
        // D209, D224 (spec 106 decision 6): personal ×2 from the next step, sticky, shown to everyone.
        // Pure room state, kept during a storage pause too (like the tab state): the next save writes it.
        if (this.timers === null || this.match.state.status === 'finished' || this.shuttingDown)
          return;
        if (!this.timers.markSlow(seat)) return;
        const slow = this.slowMessage();
        for (const c of this.clients)
          if (this.viewerOf(c) !== null && !this.watchers.has(c.sessionId)) send(c, slow);
        for (const c of this.clients) if (this.viewerOf(c) !== null) this.sendTimers(c);
        return;
      }
      if (cmd.type !== 'imBack') {
        // #68: a solo match pauses for the tab state and «Продовжити»; a room with people only for the last person at
        // the table (З405, syncPause), otherwise D157 and #67 apply. Pure state, so it is kept during a storage pause
        // too: the match must not run on with the tab hidden after it.
        const solo = this.pause;
        if (solo === null || this.shuttingDown) return;
        const now = MatchRoom.now();
        if (cmd.type === 'presence') {
          if (cmd.state === 'foreground') this.tabHidden.delete(seat);
          else this.tabHidden.add(seat);
        }
        // З405: in a room with people the pause follows who at the table is connected and looking (syncPause).
        if (this.solo === null) return this.syncPause();
        this.soloChanged(
          cmd.type === 'continue' || cmd.state === 'foreground'
            ? solo.activity(now)
            : solo.set('background', true, now),
        );
        return;
      }
      if (this.writer?.paused === true || this.shuttingDown) return reject('STORAGE_PAUSED');
      if (this.seatPresence.control(seat) !== 'substitute') return;
      this.seatPresence.playerBack(seat);
      this.presenceChanged();
    } catch (e) {
      console.error('seat handler failed', e);
      reportError('seat handler', e);
      reject('INTERNAL_ERROR');
    }
  }

  /** The substitute of a human seat now, restricted while its disconnect budget lasts (#67); null = the player. */
  private substituteOf(seat: SeatId): { restricted: boolean } | null {
    const p = this.seatPresence;
    if (p === null || p.control(seat) !== 'substitute') return null;
    return { restricted: p.restricted(seat) };
  }

  /** «Запас» and the debt timer stand for a dropped seat while its budget lasts (#67, D177). Timers synced first. */
  private refreeze(): void {
    const p = this.seatPresence;
    const timers = this.timers;
    if (p === null || timers === null) return;
    for (const seat of this.match?.state.seats.map((x) => x.seat) ?? [])
      if (p.isHuman(seat)) timers.freezeZapas(seat, p.frozen(seat));
  }

  /**
   * A seat's connection or control changed outside an action: timers are charged up to now under the old freeze,
   * refrozen, due steps run, and everyone gets the new presence and timers.
   */
  private presenceChanged(): void {
    const match = this.match;
    const timers = this.timers;
    if (match === null || timers === null) return;
    timers.sync(match.state, MatchRoom.now());
    this.refreeze();
    this.fireDue();
    this.broadcastPresence();
    for (const c of this.clients) if (this.viewerOf(c) !== null) this.sendTimers(c);
  }

  private presenceMessage(): Outgoing | null {
    const match = this.match;
    const p = this.seatPresence;
    if (match === null || p === null) return null;
    return {
      type: 'presence',
      seq: match.state.seq,
      seats: match.state.seats.map((x) => ({
        seat: x.seat,
        control: p.control(x.seat),
        connected: p.connected(x.seat),
      })),
    };
  }

  /**
   * Group 3 L2: after a restart the room knows a seat's nick only once its user joins again; the others would see
   * «Гравець 3» meanwhile. The names of the seat users it does not know yet are read from the DB, and `players` goes
   * out again. A failed read leaves the names unknown, as before.
   */
  private async loadPeople(): Promise<void> {
    const read = MatchRoom.people;
    const table = this.lobby.startedTable;
    if (read === null || table === null) return;
    const ids = table.participants.flatMap((p) => {
      const userId = p.kind === 'human' ? (this.lobby.member(p.slot)?.userId ?? null) : null;
      return userId === null || this.people.has(userId) ? [] : [userId];
    });
    if (ids.length === 0) return;
    let found: Map<string, Person>;
    try {
      found = await read(ids, this.aliasScope);
    } catch (e) {
      console.error('restored names read failed', (e as Error).message);
      reportError('restored names read', e);
      return;
    }
    let added = false;
    for (const [userId, person] of found) {
      // A join meanwhile brought a fresher name.
      if (this.people.has(userId)) continue;
      const nick =
        person.nick !== null && person.nick.length > 0 && person.nick.length <= MAX_PLAYER_NICK
          ? person.nick
          : null;
      this.people.set(userId, { nick, tag: person.tag });
      added = true;
    }
    if (added) this.broadcastPlayers();
  }

  /** Remembers a joining user's public name; a later join of the same user refreshes it. */
  private notePerson(user: SeatUser | null): void {
    if (user === null) return;
    this.joinedUsers.add(user.userId);
    // #111 decision 5: the device of the user's latest socket; the start records it per seat.
    this.devices.set(user.userId, user.deviceHash ?? null);
    if (user.appearance !== undefined) this.looks.set(user.userId, user.appearance);
    if (user.alias !== undefined) {
      const alias = minorAlias(user.userId, this.aliasScope, user.alias);
      this.people.set(user.userId, { nick: alias.nick, tag: user.aliasTag ? alias.tag : null });
      this.aliased.add(user.userId);
      return;
    }
    this.aliased.delete(user.userId);
    if (user.nick === undefined) return;
    // One bad entry would make the whole message fail the client's schema: an out-of-bounds nick shows as none.
    const nick =
      user.nick !== null && user.nick.length > 0 && user.nick.length <= MAX_PLAYER_NICK
        ? user.nick
        : null;
    this.people.set(user.userId, { nick, tag: user.tag ?? null });
  }

  /** Scenario audit r2 group 5 H-1 (З109): the waiting-room slot of each human seat. */
  private seatSlotsMessage(): Extract<Outgoing, { type: 'seatSlots' }> {
    const seats = (this.lobby.startedTable?.participants ?? []).flatMap((p, seat) =>
      p.kind === 'human' ? [{ seat: seat as SeatId, slot: p.slot }] : [],
    );
    return { type: 'seatSlots', seats };
  }

  /** D771: who sits where in the running match; the seat rows of the DB come a little later (friends/seat-ref.ts). */
  seatedUsers(): { seat: number; userId: string }[] {
    const lobby = this.lobby as Lobby | undefined;
    return (lobby?.startedTable?.participants ?? []).flatMap((p, seat) => {
      const userId = p.kind === 'human' ? (lobby?.member(p.slot)?.userId ?? null) : null;
      return userId === null ? [] : [{ seat, userId }];
    });
  }

  /** #110 decision 9: the people at the human seats whose user this room knows. */
  private playersMessage(viewer: string | null): Extract<Outgoing, { type: 'players' }> {
    const table = this.lobby.startedTable;
    const seats = (table?.participants ?? []).flatMap((p, seat) => {
      if (p.kind !== 'human') return [];
      const userId = this.lobby.member(p.slot)?.userId ?? null;
      const person = userId === null ? undefined : this.people.get(userId);
      if (userId === null || person === undefined) return [];
      // D431: a 13–17 player is not shown their own alias.
      const own = userId === viewer && this.aliased.has(userId);
      return [
        {
          seat: seat as SeatId,
          // D771: never the permanent id of another player (seat-ref.ts); the viewer knows their own.
          userId: userId === viewer ? userId : seatRef(this.roomId, seat),
          nick: own ? null : person.nick,
          tag: own ? null : person.tag,
        },
      ];
    });
    return { type: 'players', seats };
  }

  /**
   * Round-3 audit u4 M3: the waiting-room members' nicks by lobby slot (an alias for a 13–17 player, none to that player
   * themself, D431). A member whose
   * user the room does not know is absent.
   */
  private lobbyNicksMessage(viewer: string | null): Extract<Outgoing, { type: 'lobbyNicks' }> {
    const members = this.lobby.list().flatMap((m) => {
      const person = m.userId === null ? undefined : this.people.get(m.userId);
      if (person === undefined) return [];
      // D431: a 13–17 member is not shown their own alias.
      const own = m.userId === viewer && m.userId !== null && this.aliased.has(m.userId);
      return [{ slot: m.slot, nick: own ? null : person.nick }];
    });
    return { type: 'lobbyNicks', members };
  }

  /** #112 decision 5: what the waiting-room members the room knows wear, by lobby slot. */
  private lobbyAppearanceMessage(): Extract<Outgoing, { type: 'lobbyAppearance' }> {
    const members = this.lobby.list().flatMap((m) => {
      const worn = m.userId === null ? undefined : this.looks.get(m.userId);
      return worn === undefined ? [] : [{ slot: m.slot, appearance: worn }];
    });
    return { type: 'lobbyAppearance', members };
  }

  /** #112 decision 5: what the human seats whose user the room knows wear (no user ids: spectators get it too). */
  private appearanceMessage(): Extract<Outgoing, { type: 'appearance' }> {
    const table = this.lobby.startedTable;
    const seats = (table?.participants ?? []).flatMap((p, seat) => {
      if (p.kind !== 'human') return [];
      const userId = this.lobby.member(p.slot)?.userId ?? null;
      const worn = userId === null ? undefined : this.looks.get(userId);
      return worn === undefined ? [] : [{ seat: seat as SeatId, appearance: worn }];
    });
    return { type: 'appearance', seats };
  }

  /** `appearance` to every viewer, except `skip`. */
  private broadcastAppearance(skip: Client | null = null): void {
    if (this.match === null) return;
    const msg = this.appearanceMessage();
    for (const c of this.clients)
      if (c !== skip && this.viewerOf(c) !== null && !this.watchers.has(c.sessionId)) send(c, msg);
  }

  /** `players` and `seatSlots` to every member with a seat (spectators never get user ids), except `skip`. */
  private broadcastPlayers(skip: Client | null = null): void {
    if (this.match === null) return;
    const slots = this.seatSlotsMessage();
    for (const c of this.clients)
      if (c !== skip && this.viewerOf(c)?.kind === 'seat') {
        send(c, this.playersMessage(seatUserOf(c)?.userId ?? null));
        send(c, slots);
      }
  }

  /** D209: the seats with personal ×2 timers, for the mark «Таймери ×2». */
  private slowMessage(): Outgoing {
    const timers = this.timers;
    const seats = (this.match?.state.seats ?? [])
      .map((x) => x.seat)
      .filter((seat) => timers?.personalSlow(seat) === true);
    return { type: 'slow', seats };
  }

  /** Spec §25 З901: the characters of the expert bots, for the player card. */
  private botStylesMessage(): Outgoing {
    return {
      type: 'botStyles',
      seats: [...this.botStyles].map(([seat, style]) => ({ seat, style })),
    };
  }

  private broadcastPresence(): void {
    const msg = this.presenceMessage();
    if (msg === null) return;
    const left = this.leftSeatsMessage();
    for (const c of this.clients) {
      if (this.viewerOf(c) === null) continue;
      if (left !== null) send(c, left);
      send(c, msg);
    }
  }

  /**
   * Scenario audit r2 group 2 H-2: the seats left with «Вийти» (D243), so the others read «вихід», not «без зв'язку».
   * Sent before every `presence`, so a client knows a seat left before it sees the substitute take it.
   */
  private leftSeatsMessage(): Outgoing | null {
    const match = this.match;
    if (match === null) return null;
    return {
      type: 'leftSeats',
      seq: match.state.seq,
      seats: match.state.seats.map((x) => x.seat).filter((x) => this.leftSeats.has(x)),
    };
  }

  /** Room steps after an action; a failure is a room bug, logged, and the action itself stays journaled. */
  private roomSteps(): void {
    try {
      this.match?.advance(this.humanSeats());
    } catch (e) {
      console.error('room step failed', e);
      reportError('room step', e);
    }
  }

  /**
   * Applies every system action whose deadline has passed (engine-draft §5), then schedules the next wake-up. A
   * wake may come early (the Colyseus clock ticks every 50 ms) or find nothing due: it always reschedules.
   */
  private fireDue(fromWake = false): void {
    const match = this.match;
    const timers = this.timers;
    const bots = this.bots;
    const presence = this.seatPresence;
    if (match === null || timers === null || bots === null) return;
    if (this.writer?.paused === true || this.shuttingDown) return;
    // #68: a solo pause stands until it ends or runs past 30 min (60 min in all), which ends the match. З401, З405:
    // so does the pause of a room with people.
    const solo = this.pause;
    if (solo !== null && match.state.status !== 'finished') {
      const now = MatchRoom.now();
      if (solo.paused) {
        if (!solo.over(now)) {
          this.scheduleWake();
          return;
        }
        // The pause is not charged to the clock; the match ends by capital (SYS_NO_HUMANS), after the role pick
        // if it stood in one (its timer runs again; in «Без таймерів» too: no person is waited for any more).
        solo.end(now);
        timers.setPeople([]);
        timers.stand(false, now);
        this.saveSolo(false);
      } else if (!solo.ended) {
        const t = solo.tick(now);
        if (t.stillThere) this.notifyPeople({ kind: 'stillThere' });
        if (t.change !== null) {
          this.soloChanged(t.change);
          return;
        }
      }
    }
    const batches: EventBatch[] = [];
    const notices: Notice[] = [];
    let fresh: EventBatch[] = [];
    let presenceMoved = false;
    for (let guard = 0; guard < 100; guard++) {
      const now = MatchRoom.now();
      timers.sync(
        match.state,
        now,
        fresh.flatMap((b) => b.events),
      );
      bots.sync(match.state, now, timers.botsMayActAt);
      // Synced: afterChange must not add their animation window again.
      fresh = [];
      if (now < this.timersRetryAt) break;
      // #67: budgets spent and drops of 30 s change who plays and which timers stand. Refrozen on every pass: a
      // budget may also run out inside an `observe` or a reconnect.
      if (presence !== null) {
        presenceMoved = presence.tick(now).length > 0 || presenceMoved;
        this.refreeze();
        bots.sync(match.state, now, timers.botsMayActAt);
      }
      // D157, D223: no active human left, or all humans of a multi-human room gone for 2 min.
      const p =
        match.state.status === 'playing' &&
        (solo?.ended === true || (presence?.noHumansDue(now) === true && !this.nobodyConnected()))
          ? ({ type: 'SYS_NO_HUMANS' } as const)
          : timers.due(match.state, now, MatchRoom.rng);
      if (p !== null) {
        const before = match.state;
        const r = match.applySystem(p);
        if (r.ok && p.type === 'SYS_NO_HUMANS') this.endedBy = 'no_humans';
        if (!r.ok) {
          console.error(`timer action ${p.type} rejected: ${r.code}`);
          this.timersRetryAt = now + 1000;
          break;
        }
        // D114: the 2 s auto-end after the roll is no timeout and gets no notice.
        const n = timers.lastDueSilent ? null : timeoutNotice(before, p, match.state.seq);
        if (n !== null) notices.push(n);
      } else {
        const move = bots.next(match.state, now, MatchRoom.rng);
        if (move === null) break;
        if ('debtDefault' in move) {
          // #67: the full substitute cannot pay; the debt default at once, told like a timed-out debt.
          const before = match.state;
          const d = {
            type: 'SYS_TIMEOUT',
            scope: 'debt',
            turnId: before.turn?.turnId ?? -1,
          } as const;
          const r = match.applySystem(d);
          if (!r.ok) {
            console.error(`debt default of seat ${move.seat} rejected: ${r.code}`);
            this.timersRetryAt = now + 1000;
            break;
          }
          const n = timeoutNotice(before, d, match.state.seq);
          if (n !== null) notices.push(n);
        } else if (!this.botAct(match, move)) {
          // A rejected move is logged; that decision waits its delay again (then the safe default, BOT_MAX_REPEAT).
          continue;
        }
      }
      this.roomSteps();
      presence?.observe(match.state, now);
      fresh = match.drainEvents();
      batches.push(...fresh);
    }
    if (batches.length > 0) this.afterChange(batches, fresh, notices);
    else {
      if (presenceMoved) this.broadcastPresence();
      // З405: who is connected moved inside this pass (a budget, a drop): the pause follows.
      if (presenceMoved || this.nobodyConnected()) this.syncPause();
      this.scheduleWake();
      if (!fromWake) return;
      // #66: a step's 30 s or «Запас» crossed a mark the clients show (ring, «Запас», banners).
      for (const c of this.clients) if (this.viewerOf(c) !== null) this.sendTimers(c);
    }
  }

  /** A bot's intent through the same pipeline as a client's: envelope schema, then `Match.submit`. */
  private botAct(match: Match, move: BotMove): boolean {
    const env = ActionEnvelope.safeParse({
      clientActionId: botActionId(),
      seatId: move.seat,
      action: move.intent,
    });
    if (!env.success) {
      console.error(`bot of seat ${move.seat}: invalid intent`, env.error.message);
      return false;
    }
    // D231: the cooldown holds for bots too; a refused offer is no error, the bot decides again after its delay.
    if (this.tradeGate?.refuses(match.state, env.data.seatId, env.data.action, MatchRoom.now()))
      return false;
    const r = match.submit(env.data.seatId, env.data.clientActionId, env.data.action);
    if (!r.ok)
      console.error(`bot of seat ${move.seat}: ${env.data.action.type} rejected: ${r.code}`);
    return r.ok;
  }

  /**
   * After the match changed: timers (the animation window starts from `unsynced`, the events the timers have not
   * seen yet), the next wake-up, then every client's events, state and timers.
   */
  private afterChange(
    batches: readonly EventBatch[],
    unsynced: readonly EventBatch[] = batches,
    notices: readonly Notice[] = [],
    ownAction = false,
  ): void {
    const match = this.match;
    const timers = this.timers;
    if (match === null || timers === null) return;
    // Hints see every change since the last call (bot and timer actions too); the timers only the unsynced events.
    const hinted = this.observeHints(
      match.state,
      batches.flatMap((b) => b.events),
    );
    this.tradeGate?.observe(
      match.state,
      batches.flatMap((b) => b.events),
      MatchRoom.now(),
    );
    timers.sync(
      match.state,
      MatchRoom.now(),
      unsynced.flatMap((b) => b.events),
      hinted.budgetMs,
      ownAction,
    );
    this.refreeze();
    this.bots?.sync(match.state, MatchRoom.now(), timers.botsMayActAt);
    this.pause?.observe(this.waitsForPerson(match.state), MatchRoom.now());
    // З405: a surrender or a bankruptcy changes who is at the table, maybe nobody connected or nobody at all.
    this.syncPause();
    this.persist();
    this.scheduleWake();
    this.push(batches, [...notices, ...emergencyNotices(batches)]);
    this.sendHints(hinted.sends);
    if (this.friendFirstRolls.size > 0) this.reportFirstRolls(batches);
    this.reportTrades(
      this.tradeResults?.observe(
        match.state,
        batches.flatMap((b) => b.events),
      ) ?? [],
    );
    this.tradeResults?.noteHints(hinted.sends);
    // #64: a finished match no longer needs to outlive its sockets; the room goes once the last player leaves
    // (onDispose flushes the writer first).
    if (match.state.status === 'finished' && this.challenge !== null) {
      // З950: the client shows how the challenge ended; nothing is voted or rewarded here.
      this.autoDispose = true;
      if (this.clients.length === 0) void this.disconnect();
    } else if (match.state.status === 'finished') {
      // Network audit r6 M2 (spec §25 З349): the results room stays for its vote even with nobody on the line (a
      // voter away, the others gone home); rematchStep closes it at the end, or once decided with nobody left.
      this.autoDispose = false;
      if (!this.finishCounted) {
        this.finishCounted = true;
        metrics.matchesFinished.inc(this.endedBy);
      }
      this.openResults();
      // З930: the friends saw the end; the results and the rematch are the table's.
      if (this.watchAllowed)
        this.clock.setTimeout(
          () => this.setWatch(false),
          MatchRoom.watchEndMs * MatchRoom.timeScale,
        );
    } else this.maybeOfferPlayOn();
  }

  /** Queues the journal entries applied since the last call, with the state and room snapshot after them (#63). */
  private persist(): void {
    const match = this.match;
    const timers = this.timers;
    const writer = this.writer;
    if (match === null || timers === null || writer === null) return;
    const fresh = match.journal.slice(this.queuedSeq);
    if (fresh.length > 0) {
      this.queuedSeq = match.state.seq;
      writer.enqueue({
        entries: fresh,
        state: match.state,
        room: this.roomSnap(timers),
      });
    }
    if (match.state.status === 'finished')
      writer.finish(
        this.seatPresence?.turns().map((t) => {
          const left = this.leftAt.get(t.seat as SeatId);
          return left === undefined ? t : { ...t, leftSeq: left };
        }),
      );
  }

  /** The writer's view of this room (#63). */
  private writerHost(): ConstructorParameters<typeof MatchWriter>[4] {
    return {
      now: () => MatchRoom.now(),
      setTimer: (fn, ms) => this.clock.setTimeout(fn, ms * MatchRoom.timeScale),
      onConflict: () => {
        // D81: another machine owns the match now. Stop everything here; clients rejoin and find the owner.
        console.error(`match ${this.roomId}: lost to another machine, closing`);
        this.wake?.clear();
        this.wake = null;
        this.writer = null;
        void this.disconnect(MOVED_CLOSE_CODE);
      },
      onPause: () => {
        console.error(`match ${this.roomId}: storage unavailable, match paused`);
        this.wake?.clear();
        this.wake = null;
        this.notifyAll({ kind: 'storagePause' });
        // No deadline runs while the match stands: clients stop their countdowns.
        for (const c of this.clients) if (this.viewerOf(c) !== null) this.sendTimers(c);
      },
      onResume: () => {
        const match = this.match;
        const timers = this.timers;
        if (match === null || timers === null) return;
        // D81: decision timers start again with their full duration; the paused time is not charged.
        const now = MatchRoom.now();
        timers.restartDecisions(now);
        timers.sync(match.state, now);
        this.bots?.sync(match.state, now, timers.botsMayActAt);
        this.scheduleWake();
        this.notifyAll({ kind: 'resumed' });
        // #68: a solo pause that began or holds during the outage still stands.
        if (this.pause?.paused === true) this.notifyAll({ kind: 'soloPause' });
        for (const c of this.clients) if (this.viewerOf(c) !== null) this.sendTimers(c);
      },
    };
  }

  private notifyAll(notice: Notice['notice']): void {
    const seq = this.match?.state.seq ?? 0;
    for (const c of this.clients) {
      if (this.viewerOf(c) === null) continue;
      send(c, { type: 'notice', seq, notice });
    }
  }

  /** A notice for the people's own seats only (not spectators), e.g. «Продовжити?» (#68). */
  private notifyPeople(notice: Notice['notice']): void {
    const seq = this.match?.state.seq ?? 0;
    for (const c of this.clients) {
      if (this.viewerOf(c)?.kind !== 'seat') continue;
      send(c, { type: 'notice', seq, notice });
    }
  }

  /** «Без таймерів»: the match waits for the person's own decision (the idle count runs, #68 rule 2). */
  private waitsForPerson(state: MatchState): boolean {
    const p = this.seatPresence;
    // The role pick waits for the person too: in «Без таймерів» it has no timer then (round-4 audit u4 M4), and the
    // idle prompt is what moves it on (D144, D196).
    if (p === null || (state.status !== 'playing' && state.status !== 'rolePick')) return false;
    if (state.interrupts[state.interrupts.length - 1]?.kind === 'auction') return false;
    return pendingDecisions(state).some(
      (x) => x.decision.kind !== 'tradeReply' && p.control(x.seat) === 'human',
    );
  }

  /**
   * Scenario audit r7 g3 (spec §25 З405, D665, replaces the 2 min end of D157 in a room with people; З401 before it):
   * the people still at the table are the human seats in play (not bankrupt or surrendered) that did not leave with
   * «Вийти». When none of them is connected, the match pauses up to 30 min (D223, as a solo pause), whoever dropped
   * first and for how long. The first one back ends the pause; the others are then substituted as usual (#67). When
   * every connected one has the tab hidden, it pauses too, so «Запас» does not burn with nobody looking.
   */
  private atTable(): SeatId[] {
    const match = this.match;
    if (match === null) return [];
    const inPlay = new Set(
      match.state.seats.filter((x) => x.status === 'active').map((x) => x.seat),
    );
    return this.humanSeats().filter((seat) => inPlay.has(seat) && !this.leftSeats.has(seat));
  }

  /** З405: people are at the table and none of them is connected. */
  private nobodyConnected(): boolean {
    const presence = this.seatPresence;
    if (presence === null || this.lonePause === null) return false;
    // After a restore nobody is connected yet: unless the match stood before it, the people get the reconnect grace
    // first, so the timers count on from the snapshot (#65) instead of standing at once.
    const pause = this.lonePause;
    if (MatchRoom.now() < presence.graceEnd && !pause.paused && !pause.carriesPause) return false;
    const table = this.atTable();
    return table.length > 0 && table.every((seat) => !presence.connected(seat));
  }

  private syncPause(): void {
    const presence = this.seatPresence;
    const pause = this.lonePause;
    const match = this.match;
    if (presence === null || pause === null || match === null) return;
    if (match.state.status === 'finished' || this.shuttingDown) return;
    const now = MatchRoom.now();
    const connected = this.atTable().filter((seat) => presence.connected(seat));
    const dropped = this.nobodyConnected();
    const hidden = connected.length > 0 && connected.every((seat) => this.tabHidden.has(seat));
    const a = pause.set('disconnected', dropped, now);
    const b = pause.set('background', hidden, now);
    // No disconnect budget is spent while the room stands (a hidden tab counts as connected there).
    presence.hold(now, pause.paused);
    this.soloChanged(a ?? b);
  }

  /**
   * #68 rule 3: the solo match stood or goes on. A pause charges the timers up to now and stops them, bots and the
   * clock; going on restarts decision timers with their full duration (D81). Everyone is told, `matches.status`
   * follows, and the snapshot keeps the pause totals.
   */
  private soloChanged(change: PauseChange): void {
    const match = this.match;
    const timers = this.timers;
    if (change === null || match === null || timers === null) return;
    if (match.state.status === 'finished') return;
    const now = MatchRoom.now();
    const paused = change === 'paused';
    if (paused) this.wake?.clear();
    timers.sync(match.state, now);
    timers.stand(paused, now);
    if (!paused) {
      timers.sync(match.state, now);
      this.bots?.sync(match.state, now, timers.botsMayActAt);
      this.pause?.observe(this.waitsForPerson(match.state), now);
    }
    this.saveSolo(paused);
    // During a storage pause the match stands anyway; its own `resumed` tells the clients (and re-sends this pause).
    if (this.writer?.paused !== true) {
      this.notifyAll({ kind: paused ? 'soloPause' : 'resumed' });
      for (const c of this.clients) if (this.viewerOf(c) !== null) this.sendTimers(c);
    }
    this.scheduleWake();
  }

  /** `matches.status` and a fresh snapshot with the pause totals when the journal is written up to now (#68). */
  private saveSolo(paused: boolean): void {
    const store = MatchRoom.persistence?.store;
    const writer = this.writer;
    const match = this.match;
    const timers = this.timers;
    if (store === undefined || writer === null || match === null || timers === null) return;
    const id = this.roomId;
    const log = (what: string) => (e: unknown) => {
      console.error(`match ${id}: ${what} failed`, (e as Error).message);
      return false;
    };
    const snap =
      writer.writtenSeq === match.state.seq && store.snapshot !== undefined
        ? {
            seq: match.state.seq,
            state: match.state,
            room: this.roomSnap(timers),
          }
        : null;
    // One write after another, so a quick background/foreground lands in order.
    this.soloSaves = this.soloSaves
      .then(() => store.setStatus?.(id, paused ? 'paused' : 'playing'))
      .catch(log('pause status'))
      .then(() => (snap === null ? false : store.snapshot?.(id, snap)))
      .catch(log('pause snapshot'))
      .then(() => undefined);
  }

  /** The room's part of a snapshot (#63); spec §25 З425: with the seats left with «Вийти» and the seq they left at. */
  private roomSnap(timers: RoomTimers): RoomSnapshot {
    return roomSnapshot(
      timers.snapshot(),
      this.seatPresence?.snapshot(),
      this.pause?.snapshot(),
      [...this.leftAt].filter(([seat]) => this.leftSeats.has(seat)),
    );
  }

  /**
   * Spec §25 З425 (scenario audit r7 group 3, Low after PR 901): «Вийти» or a return writes a fresh snapshot once the
   * journal queued so far is written, so a restart or an urgent rollout keeps who left even when no move follows. A
   * batch queued after it carries the same seats anyway.
   */
  private saveLeft(): void {
    const store = MatchRoom.persistence?.store;
    const writer = this.writer;
    if (store?.snapshot === undefined || writer === null) return;
    const id = this.roomId;
    this.leftSaves = this.leftSaves
      .then(() => writer.flush())
      .then(() => {
        const match = this.match;
        const timers = this.timers;
        if (match === null || timers === null || this.writer !== writer) return false;
        if (writer.writtenSeq !== match.state.seq || match.state.status === 'finished')
          return false;
        return store.snapshot?.(id, {
          seq: match.state.seq,
          state: match.state,
          room: this.roomSnap(timers),
        });
      })
      .catch((e: unknown) => {
        console.error(`match ${id}: left snapshot failed`, (e as Error).message);
        return false;
      })
      .then(() => undefined);
  }

  private scheduleWake(): void {
    const match = this.match;
    const timers = this.timers;
    this.wake?.clear();
    this.wake = null;
    if (match === null || timers === null || match.state.status === 'finished') return;
    if (this.writer?.paused === true || this.shuttingDown) return;
    const now = MatchRoom.now();
    const solo = this.pause?.nextWake(now) ?? Number.POSITIVE_INFINITY;
    // #68: while a solo pause stands only its own end can wake the room.
    const at = Math.max(
      this.pause?.paused === true
        ? solo
        : Math.min(
            timers.nextWake(match.state, now) ?? Number.POSITIVE_INFINITY,
            this.bots?.nextWake() ?? Number.POSITIVE_INFINITY,
            // SYS_NO_HUMANS waits for `playing` (the engine refuses it in the role pick): no hot loop meanwhile.
            match.state.status === 'playing'
              ? (this.seatPresence?.nextWake(now) ?? Number.POSITIVE_INFINITY)
              : Math.max(now + 1000, this.seatPresence?.nextWake(now) ?? Number.POSITIVE_INFINITY),
            solo,
            // З405: the pause may start when the reconnect grace after a restore ends.
            this.lonePause !== null &&
              this.seatPresence !== null &&
              this.seatPresence.graceEnd > now
              ? this.seatPresence.graceEnd
              : Number.POSITIVE_INFINITY,
          ),
      this.timersRetryAt,
    );
    if (Number.isFinite(at)) {
      this.wake = this.clock.setTimeout(
        () => this.batchMessages(() => this.fireDue(true)),
        Math.max(0, (at - now) * MatchRoom.timeScale),
      );
    }
  }

  /** Every client gets the new events and state projected for its own viewer (engine-draft §7), and the timers. */
  private push(batches: readonly EventBatch[], notices: readonly Notice[]): void {
    const match = this.match;
    if (match === null) return;
    if (!this.recentFromJournal)
      this.recent = keepRecent([...this.recent, ...batches], HISTORY_KEPT);
    // The seats first; then the spectators, for whom everything is projected once however many they are (З930).
    const watching: Client[] = [];
    for (const c of this.clients) {
      const viewer = this.viewerOf(c);
      if (viewer === null) continue;
      if (viewer.kind === 'spectator') watching.push(c);
      else this.pushTo([c], viewer, match, batches, notices);
    }
    if (watching.length === 0) return;
    const slow = watching.filter((c) => this.watchers.has(c.sessionId) && backlogged(c));
    this.dropWatchers(slow.map((c) => c.sessionId));
    this.pushTo(
      watching.filter((c) => !slow.includes(c)),
      { kind: 'spectator' },
      match,
      batches,
      notices,
    );
  }

  private pushTo(
    clients: readonly Client[],
    viewer: Viewer,
    match: Match,
    batches: readonly EventBatch[],
    notices: readonly Notice[],
  ): void {
    const tell = (msg: Outgoing | EventsMessage): void => {
      for (const c of clients) send(c, msg);
    };
    // A projection that fails its schema is a bug: logged, and the other clients still get theirs.
    try {
      for (const b of batches) for (const m of eventMessages(b, match.state, viewer)) tell(m);
    } catch (e) {
      console.error('events projection failed', e);
      reportError('events projection', e);
    }
    try {
      tell(stateMessage(match.state, viewer));
      const left = this.leftSeatsMessage();
      if (left !== null) tell(left);
      const presence = this.presenceMessage();
      if (presence !== null) tell(presence);
      for (const c of clients) this.sendTimers(c);
      for (const m of noticeMessages(notices, viewer)) tell(m);
    } catch (e) {
      console.error('state projection failed', e);
      reportError('state projection', e);
    }
  }

  /** A member's seat, or the spectator projection; null for a socket not bound to the match. */
  private viewerOf(client: Client): Viewer | null {
    if (this.spectators.has(client.sessionId)) return { kind: 'spectator' };
    const slot = this.slotBySession.get(client.sessionId);
    if (slot === undefined) return null;
    const seat = this.lobby.seatOf(slot);
    return seat === null ? { kind: 'spectator' } : { kind: 'seat', seat };
  }

  private sendTimers(client: Client): void {
    const match = this.match;
    const timers = this.timers;
    if (match === null || timers === null) return;
    const now = MatchRoom.now();
    // З930: a friend gets the match clock alone. The seats' own times tell who plays with the personal ×2 timers.
    if (this.watchers.has(client.sessionId)) {
      send(client, {
        type: 'timers',
        seq: match.state.seq,
        clockMs: Math.floor(timers.clockMs),
        limitMs: match.state.settings.matchLimitMin * 60_000,
        deadlines: [],
      });
      return;
    }
    send(client, {
      type: 'timers',
      seq: match.state.seq,
      clockMs: Math.floor(timers.clockMs),
      limitMs: match.state.settings.matchLimitMin * 60_000,
      deadlines: (this.writer?.paused === true ? [] : timers.deadlines()).map((d) => ({
        scope: d.scope,
        seat: d.seat,
        msLeft: Math.max(0, Math.floor(d.at - now)),
        ...(d.auto === true ? { auto: true as const } : {}),
      })),
      zapas: timers.zapasLeft(),
      turnBudgetMs: timers.turnBudgetMs,
      turnBudgetMsLeft:
        timers.turnBudgetMsLeft === null ? null : Math.floor(timers.turnBudgetMsLeft),
    });
    // Group 3 H3: no run while storage pauses the match (no deadline runs then either).
    const run = this.writer?.paused === true ? null : timers.zapasRun(now);
    send(client, {
      type: 'zapasRun',
      seq: match.state.seq,
      seat: run?.seat ?? null,
      inMs: run?.inMs ?? 0,
    });
  }

  private start(client: Client, by: number): void {
    // D208: members in a web checkout hold the start; it goes ahead when they finish, or after 2 min without them.
    if (this.heldStart && by === this.lobby.host) return;
    const now = MatchRoom.now();
    if (
      !this.fixedRoom &&
      by === this.lobby.host &&
      !this.lobby.started &&
      this.payingHolders(now).length > 0
    ) {
      this.heldStart = true;
      this.heldHost = by;
      this.heldUntil = now + CHECKOUT_HOLD_MS;
      this.resolveHeldStart();
      return;
    }
    // З950: the prepared table has the person first.
    const table = this.lobby.start(by, MatchRoom.rng, null, this.challenge !== null);
    if (typeof table === 'string') {
      send(client, { type: 'rejected', clientActionId: null, code: table });
      return;
    }
    this.begin(table);
  }

  /** Lobby members (not the host, who pressed start) whose open checkout still holds the start. */
  private payingHolders(now: number): { slot: number; checkoutId: string; until: number }[] {
    const host = this.lobby.host;
    return this.lobby.list().flatMap((m) => {
      if (m.slot === host || m.userId === null) return [];
      const h = MatchRoom.checkouts.holding(m.userId, now);
      return h === null ? [] : [{ slot: m.slot, ...h }];
    });
  }

  private payingChanged(): void {
    if (this.lobby.started) return;
    if (this.heldStart) {
      this.resolveHeldStart();
      return;
    }
    this.broadcastPaying();
    // The «в оплаті» marks also go when a hold runs out with nothing new from the shop.
    this.payingWake?.clear();
    this.payingWake = null;
    const now = MatchRoom.now();
    const ends = this.lobby.list().flatMap((m) => {
      const until = m.userId === null ? null : MatchRoom.checkouts.holdsUntil(m.userId, now);
      return until === null ? [] : [until];
    });
    if (ends.length > 0)
      this.payingWake = this.clock.setTimeout(
        () => this.payingChanged(),
        Math.min(...ends) - now + 1,
      );
  }

  private cancelHeldStart(): void {
    this.heldStart = false;
    this.heldHost = null;
    this.heldSlots.clear();
    this.payingWake?.clear();
    this.payingWake = null;
  }

  /**
   * #237 decision 7: re-checks a held start. It waits at most 2 min from the press (D208). A holder whose checkout's
   * 2 min ran out, or who still pays when the hold ends, loses the slot if that same checkout is still open (like
   * leaving before the start); then the start goes ahead. A new host did not press start: the hold is dropped.
   */
  private resolveHeldStart(): void {
    try {
      if (this.lobby.started || !this.heldStart) return;
      if (this.lobby.host !== this.heldHost) {
        this.cancelHeldStart();
        this.payingChanged();
        return;
      }
      const now = MatchRoom.now();
      const holders = now >= this.heldUntil ? [] : this.payingHolders(now);
      for (const h of holders) this.heldSlots.set(h.slot, h.checkoutId);
      for (const [slot, checkoutId] of [...this.heldSlots]) {
        if (holders.some((h) => h.slot === slot)) continue;
        this.heldSlots.delete(slot);
        if (
          this.lobby.member(slot) !== undefined &&
          slot !== this.lobby.host &&
          MatchRoom.checkouts.isOpenId(checkoutId)
        ) {
          this.lobby.leave(slot);
          this.unbindSlot(slot, null, PAYING_RELEASED_CLOSE_CODE);
          this.broadcastLobby();
        }
      }
      this.payingWake?.clear();
      this.payingWake = null;
      if (holders.length > 0) {
        const next = Math.min(this.heldUntil, ...holders.map((h) => h.until));
        this.payingWake = this.clock.setTimeout(() => this.resolveHeldStart(), next - now + 1);
        this.broadcastPaying();
        return;
      }
      const host = this.lobby.host;
      this.cancelHeldStart();
      if (host === null) return;
      const table = this.lobby.start(host, MatchRoom.rng);
      if (typeof table === 'string') {
        this.broadcastPaying();
        return;
      }
      this.begin(table);
    } catch (e) {
      console.error('held start failed', e);
      reportError('start', e);
    }
  }

  /** The `paying` message as it stands now; null outside the waiting room. */
  private payingMessage(): { type: 'paying'; slots: number[]; startInMs: number | null } | null {
    if (this.lobby.started || this.fixedRoom) return null;
    const now = MatchRoom.now();
    const slots = this.lobby
      .list()
      .flatMap((m) =>
        m.userId !== null && MatchRoom.checkouts.holdsUntil(m.userId, now) !== null ? [m.slot] : [],
      );
    const holders = this.heldStart && now < this.heldUntil ? this.payingHolders(now) : [];
    const startInMs =
      holders.length > 0
        ? Math.min(this.heldUntil, Math.max(...holders.map((h) => h.until))) - now
        : null;
    return { type: 'paying', slots, startInMs };
  }

  private broadcastPaying(): void {
    const msg = this.payingMessage();
    if (msg === null) return;
    const key = JSON.stringify(msg);
    if (key === this.payingSent) return;
    this.payingSent = key;
    for (const c of this.clients) if (this.slotBySession.has(c.sessionId)) send(c, msg);
  }

  private stopPaying(): void {
    this.payingOff?.();
    this.payingOff = null;
    this.cancelHeldStart();
  }

  /** The match starts on a drawn table (host start, or a rematch room at once). */
  private begin(table: StartedTable): void {
    this.stopPaying();
    this.skinLapse();
    const skinHost = this.skinHost === null ? undefined : this.lobby.member(this.skinHost);
    this.skinOwner = this.skinTrial ? null : (skinHost?.userId ?? null);
    // #68: the effective settings of the waiting room (learning values while a newcomer is in it, D143).
    const host = this.settings.host(this.lobby.hasNewcomer, this.lobby.list().length);
    this.setup = matchSetup(this.lobby.seats, host);
    this.startSettings = host;
    // The code is free again and nobody can find the room by it; rejoin stays by matchId.
    this.startedCode = this.code;
    if (this.code !== null) roomCodes.release(this.code);
    this.code = null;
    void this.setMetadata({ code: null });
    this.expiry?.clear();
    this.expiry = null;
    // The match outlives its sockets (ADR 0006 §5).
    this.autoDispose = false;
    const botSeatList = botSeats(table.participants);
    const humans = table.participants.flatMap((_, seat) =>
      botSeatList.includes(seat as SeatId) ? [] : [seat as SeatId],
    );
    // #95 decision 2: the person of a first game is offered the Builder, and the room picks it for them below.
    const builderFor = this.preset ? (humans[0] ?? null) : null;
    // Р6-К7: a person on a first match gets a simple role among its two. A rematch follows a finished match, so
    // its players are not new (their stored count is from before it); an invited friend is not looked at.
    const newcomers =
      this.isRematch || this.challenge !== null
        ? []
        : humans.filter((seat) => {
            const p = table.participants[seat];
            const member = p?.kind === 'human' ? this.lobby.member(p.slot) : undefined;
            return member !== undefined && isNewcomer(member);
          });
    this.match = Match.start(
      dealStart(this.setup, table.seatOrder, MatchRoom.rng),
      MatchRoom.rng,
      builderFor,
      newcomers,
      // D285: with bots at the table, they are dealt around the people's role cards.
      botSeatList.length > 0 ? humans : [],
    );
    if (builderFor !== null) {
      const r = this.match.submit(builderFor, randomUUID(), { type: 'PICK_ROLE', role: 'builder' });
      if (!r.ok) {
        console.error(`first game: PICK_ROLE builder rejected: ${r.code}`);
        reportError('first game builder', new Error(r.code));
      }
    }
    const challenge = this.challenge;
    if (challenge !== null) this.match.prepare((state) => layChallenge(state, challenge));
    this.startedAtMs = MatchRoom.now();
    this.timers = new RoomTimers(this.setup.settings, MatchRoom.now(), this.setup.timing);
    this.tradeGate = new TradeGate(this.setup.settings.tradeCooldownSec * 1000, this.match.state);
    this.tradeResults = new TradeResults();
    // D120, #97: bots at the weakest human's level (lock, else ladder); solo = that human's level. A first game
    // always plays the easy bots (D133).
    const level: BotLevel = this.preset
      ? 'easy'
      : (challenge?.bots ??
        roomBotLevel(
          table.participants.flatMap((p) =>
            p.kind === 'human' ? [this.lobby.member(p.slot)?.botLevel ?? null] : [],
          ),
        ));
    // Spec §25 З5: a newcomer alone with bots gets the first game's bots whichever button started the match, so its
    // first finished match shows building. Matches with other people and every later match are untouched.
    this.newcomerBots = !this.preset && humans.length === 1 && newcomers.length === 1;
    this.seatPresence = new SeatPresence(humans, MatchRoom.now());
    // #68: a match with one person pauses in the background; «Без таймерів» asks «Продовжити?».
    this.solo = humans.length === 1 ? new SoloPause(this.setup.timing.noTimers) : null;
    this.lonePause = humans.length >= 2 ? new SoloPause(false) : null;
    this.timers.setPeople(humans);
    // A member in its reconnection window at the start is disconnected from the first second. So is one away from the
    // waiting room (scenario audit r5 g1 C-1, З366): its seat is kept, a substitute bot plays it, and it comes back to
    // its own seat as after a drop in the match (the seat token or its account).
    table.participants.forEach((x, seat) => {
      if (x.kind !== 'human' || this.lobby.member(x.slot)?.connected !== false) return;
      const now = MatchRoom.now();
      this.seatPresence?.setConnected(seat as SeatId, false, now);
      // As `setConnected` for a drop: back, the member hears how many turns the substitute played (botPlayed).
      this.droppedAtTurns.set(seat as SeatId, 0);
      this.seatDroppedAt.set(seat as SeatId, now);
    });
    if (level === 'expert') this.botStyles = dealStyles(this.roomId, botSeatList);
    this.bots = new RoomBots(
      new Map(botSeatList.map((x) => [x, createBot(level, this.botStyles.get(x))])),
      humans,
      MatchRoom.botDelayMs,
      (seat) => this.substituteOf(seat),
      MatchRoom.routineDelayMs(),
      this.preset || this.newcomerBots,
    );
    const hostSlot = this.lobby.host;
    // З930: the permission given in the waiting room goes on only with the host who gave it.
    if (this.watchHost !== hostSlot) this.watchAllowed = false;
    this.watchHost = hostSlot;
    const hostSeat = table.participants.findIndex((p) => p.kind === 'human' && p.slot === hostSlot);
    const persistence = MatchRoom.persistence;
    if (persistence !== null && challenge === null) {
      this.writer = new MatchWriter(
        persistence.store,
        this.roomId,
        this.seatRows(table.participants, level),
        0,
        this.writerHost(),
        persistence.health,
        // What the restore (#64) rebuilds the setup from.
        {
          protocolVersion: PROTOCOL_VERSION,
          seats: this.lobby.seats,
          ...host,
          ...(this.preset ? { preset: 'firstGame' } : {}),
          ...(this.newcomerBots ? { newcomerBots: true } : {}),
          ...(this.skin === ROOM_SKIN ? {} : { skin: this.skin }),
          // #113 part 2: read by the meta job (S02 «Реванш», S06 «Господар»); the restore ignores them.
          ...(this.isRematch ? { rematch: true } : {}),
          ...(hostSeat >= 0 ? { hostSeat } : {}),
        },
      );
    }
    this.startHints(
      humans.map((seat) => {
        const p = table.participants[seat];
        const slot = p?.kind === 'human' ? p.slot : null;
        return {
          seat,
          userId: slot === null ? null : (this.lobby.member(slot)?.userId ?? null),
          hints: slot === null ? true : (this.hintPrefs.get(slot) ?? true),
        };
      }),
      level,
      botSeatList,
    );
    for (const c of this.clients) this.sendWelcome(c);
    this.broadcastPlayers();
    this.broadcastAppearance();
    this.tellWatching();
    try {
      this.reportStart(table, humans, botSeatList.length, host);
    } catch (e) {
      reportError('analytics game_start', e);
    }
    this.afterChange(this.match.drainEvents());
    const solo = humans[0];
    if (this.solo !== null && solo !== undefined && !this.seatPresence.connected(solo))
      this.soloChanged(this.solo.set('disconnected', true, MatchRoom.now()));
  }

  /**
   * A match rebuilt after a restart (#64, D81): engine state from the snapshot plus the journal tail, the dedup
   * answers from the journal, seats and their token hashes from `match_seats`, the room clock and offers from
   * RoomSnapshot. Decision timers start with their full duration; every member is disconnected until it rejoins.
   */
  private restoreMatch(rec: Recovery): void {
    const persistence = MatchRoom.persistence;
    if (persistence === null) throw new Error('restore without storage');
    // The effective room settings stored at the start (#63, #68); the protocol version they came with does not matter.
    const settings = StoredSettings.parse(rec.match.settings);
    this.roomId = rec.match.id;
    // З459: a match rebuilt here is no longer one that ended here.
    MatchRoom.forgetEnded(rec.match.id);
    this.aliasScopeSet = rec.match.aliasScope ?? undefined;
    this.preset = settings.preset === 'firstGame';
    this.newcomerBots = settings.newcomerBots === true;
    this.maxClients = roomPlaces(settings.seats);
    this.setup = matchSetup(settings.seats, settings);
    // #117: the board the match was dealt on; who chose it is not stored, so a rematch after a restart gets the default.
    this.skin = settings.skin ?? ROOM_SKIN;
    this.startSettings = {
      limitMin: settings.limitMin,
      stepSec: settings.stepSec,
      reserveSec: settings.reserveSec,
      calmPace: settings.calmPace,
      learningPace: settings.learningPace,
      noTimers: settings.noTimers,
    };
    const match = Match.restore(rec.journal, rec.snapshot, MatchRoom.rng);
    this.recentFromJournal = true;
    this.restoredMatch = true;
    // #74: a match that already ended before the restart was counted by the machine that ran it.
    this.finishCounted = match.state.status === 'finished';
    this.startedAtMs = rec.match.startedAt?.getTime() ?? MatchRoom.now();
    const first = rec.journal[0]?.action;
    if (first?.type !== 'SYS_START') throw new Error(`match ${rec.match.id}: no SYS_START`);
    const tokens = new Map<number, string>();
    const users = new Map<number, string>();
    const joined = new Map<number, number>();
    for (const s of rec.seats) {
      if (s.joinedSeq != null) joined.set(s.seat, s.joinedSeq);
      if (s.tokenHash !== null) tokens.set(s.seat, s.tokenHash);
      if (s.userId !== null) users.set(s.seat, s.userId);
    }
    this.lobby = Lobby.restored(settings.seats, first.seatOrder, tokens, users, joined);
    this.code = null;
    void this.setMetadata({ code: null });
    this.creatorJoined = true;
    this.autoDispose = false;
    const room = RoomSnapshot.safeParse(rec.snapshot?.room);
    if (!room.success)
      console.error(`match ${rec.match.id}: room snapshot unreadable, clock from 0`);
    const snap = room.success
      ? room.data
      : RoomSnapshot.parse({ v: ROOM_SNAPSHOT_VERSION, clockMs: 0 });
    this.timers = RoomTimers.restore(this.setup.settings, MatchRoom.now(), snap, this.setup.timing);
    const table = this.lobby.startedTable;
    if (table === null) throw new Error('restored lobby has no table');
    const botSeatList = botSeats(table.participants);
    const humans = match.state.seats.map((x) => x.seat).filter((x) => !botSeatList.includes(x));
    const stored = rec.seats.find((s) => s.botLevel !== null)?.botLevel;
    const level = BOT_LEVELS.find((l) => l === stored) ?? roomBotLevel(humans.map(() => null));
    // #67: budgets and counters carry over; everyone is disconnected and the first 30 s spend no budget.
    this.seatPresence = new SeatPresence(humans, MatchRoom.now(), snap.presence);
    // Spec §25 З425: who left with «Вийти» stays left after a restart (the hub no longer calls them back, the others
    // read «вихід з гри», and the finish still writes `left_seq` for XP and placing). Only a seat still active goes
    // back to its substitute here; one that surrendered or went bankrupt since keeps only the mark.
    for (const [seat, seq] of snap.left) {
      const x = seat as SeatId;
      if (!humans.includes(x)) continue;
      this.leftSeats.add(x);
      this.leftAt.set(x, seq);
      if (match.state.seats.find((y) => y.seat === x)?.status === 'active')
        this.seatPresence.leave(x, MatchRoom.now());
    }
    // #68: the pause totals carry over; the person is disconnected until it rejoins, so the match stands.
    const totals = { pauseMsTotal: snap.pauseMsTotal, pauseStartedAt: snap.pauseStartedAt };
    this.solo = humans.length === 1 ? new SoloPause(this.setup.timing.noTimers, totals) : null;
    this.lonePause = humans.length >= 2 ? new SoloPause(false, totals) : null;
    this.timers.setPeople(humans);
    // Dealt over the seats that started as bots (`bot-N` in the journal), so one a friend took since shifts nobody.
    if (level === 'expert')
      this.botStyles = dealStyles(
        this.roomId,
        first.seatOrder.flatMap((id, i) => (id.startsWith('bot-') ? [i as SeatId] : [])),
      );
    this.bots = new RoomBots(
      new Map(botSeatList.map((x) => [x, createBot(level, this.botStyles.get(x))])),
      humans,
      MatchRoom.botDelayMs,
      (seat) => this.substituteOf(seat),
      MatchRoom.routineDelayMs(),
      this.preset || (this.newcomerBots && humans.length === 1),
    );
    this.match = match;
    this.queuedSeq = match.state.seq;
    this.tradeGate = new TradeGate(this.setup.settings.tradeCooldownSec * 1000, match.state);
    this.tradeResults = new TradeResults();
    // #96: the «Підказки» choice is not stored; after a restart hints are on, the ledger comes from the DB.
    this.startHints(
      humans.map((seat) => ({ seat, userId: users.get(seat) ?? null, hints: true })),
      level,
      botSeatList,
    );
    this.writer = new MatchWriter(
      persistence.store,
      this.roomId,
      null,
      rec.match.lastSeq,
      this.writerHost(),
      persistence.health,
    );
    this.roomSteps();
    this.seatPresence.observe(match.state, MatchRoom.now());
    this.refreeze();
    this.afterChange(match.drainEvents());
    this.soloChanged(this.solo?.set('disconnected', true, MatchRoom.now()) ?? null);
    // З405: in a room with people the pause holds while nobody at the table is connected.
    this.syncPause();
  }

  /** #96: hints for the people of a started or restored match; the ledgers load in the background. */
  private startHints(
    seats: readonly { seat: SeatId; userId: string | null; hints: boolean }[],
    level: BotLevel,
    botSeatList: readonly SeatId[],
  ): void {
    this.hintBots = { level, seats: new Set(botSeatList) };
    this.hints = new RoomHints(seats, {
      // #95 decision 8: mandatory in «Перша гра».
      mandatory: this.preset,
      // З950: a prepared table says nothing about what the person has learnt in real matches.
      store: this.challenge === null ? MatchRoom.ledger : null,
      tradeCooldownMs: this.setup.settings.tradeCooldownSec * 1000,
      onError: (e) => {
        console.error('ledger', (e as Error).message);
        reportError('ledger', e);
      },
    });
    this.hintsSeen = this.match?.state ?? null;
    void this.hints.load();
  }

  /** Hints due after the actions since the last call; never throws out (a bug costs the hint, not the match). */
  private observeHints(
    state: MatchState,
    events: readonly DomainEvent[],
  ): { sends: ReadonlyMap<SeatId, readonly HintMessage[]>; budgetMs: number } {
    const before = this.hintsSeen;
    this.hintsSeen = state;
    const hints = this.hints;
    const none = { sends: new Map<SeatId, readonly HintMessage[]>(), budgetMs: 0 };
    if (hints === null || before === null || events.length === 0) return none;
    try {
      return hints.observe(
        before,
        state,
        events,
        MatchRoom.now(),
        (buyer, target, cell) => {
          const bots = this.hintBots;
          const bot =
            bots !== null && bots.seats.has(target)
              ? {
                  level: bots.level,
                  style: this.botStyles.get(target),
                  table: { humans: this.humanSeats(), newcomers: [] },
                }
              : null;
          try {
            return offerButton(state, buyer, target, cell, bot);
          } catch (e) {
            reportError('ledger offer', e);
            return null;
          }
        },
        // Only people at the table see a hint: not a dropped seat its substitute plays, not one that left (D243).
        (seat) => !this.leftSeats.has(seat) && this.seatPresence?.connected(seat) !== false,
      );
    } catch (e) {
      console.error('ledger hints failed', e);
      reportError('ledger hints', e);
      return none;
    }
  }

  /** #96: the «Підказки» choice of a lobby slot, also for the seat it holds in a running match. */
  private setHintPref(slot: number, on: boolean): void {
    this.hintPrefs.set(slot, on);
    const seat = this.lobby.startedTable?.participants.findIndex(
      (p) => p.kind === 'human' && p.slot === slot,
    );
    if (seat !== undefined && seat >= 0) this.hints?.setHints(seat as SeatId, on);
  }

  /** Each hint only to its own seat's sockets: never to spectators or other seats. */
  private sendHints(sends: ReadonlyMap<SeatId, readonly HintMessage[]>): void {
    if (sends.size === 0) return;
    for (const c of this.clients) {
      const viewer = this.viewerOf(c);
      if (viewer?.kind !== 'seat') continue;
      for (const h of sends.get(viewer.seat) ?? []) send(c, h);
    }
  }

  /** #72 drain: when this match is handed over at the latest; null while the room waits (it expires, D86). */
  deadlineAt(): number | null {
    const match = this.match;
    if (match === null) return null;
    // Network audit r5 H2: a finished match holds a draining machine for its results room and rematch vote only,
    // never past the longest window from the end (60 s + 45 s) and the time to make the rematch room elsewhere.
    if (match.state.status === 'finished') {
      const vote = this.rematch;
      if (vote === null || this.resultsOpenedAt === null) return 0;
      if (vote.done && !this.rematchCreating) return 0;
      const longest = this.resultsOpenedAt + MatchRoom.resultsWindowMs + MatchRoom.rematchWindowMs;
      return Math.min(vote.closeAt, longest) + REMATCH_CREATE_ALLOWANCE_MS;
    }
    return drainDeadline(this.startedAtMs, match.state.settings.matchLimitMin);
  }

  /** Human seats of the started match (bots never vote or count). */
  private humanSeats(): SeatId[] {
    const table = this.lobby.startedTable;
    if (table === null) return [];
    return table.participants.flatMap((p, seat) => (p.kind === 'human' ? [seat as SeatId] : []));
  }

  private connectedSeats(): Set<SeatId> {
    const out = new Set<SeatId>();
    const table = this.lobby.startedTable;
    for (const seat of this.humanSeats()) {
      const p = table?.participants[seat];
      if (p?.kind === 'human' && this.lobby.member(p.slot)?.connected === true) out.add(seat);
    }
    return out;
  }

  /**
   * Tech-lead audit r4 M4 (spec §25 З356): where each person of the match is for the rematch vote. Left = «На головну»
   * on the results (until a new vote of theirs) or «Вийти» during the match; dropped = lost the socket less than a
   * reconnect window ago.
   */
  private rematchPlaces(now: number = MatchRoom.now()): Map<SeatId, RematchPlace> {
    const connected = this.connectedSeats();
    const graceMs = MatchRoom.reconnectWindowSec * 1000;
    const out = new Map<SeatId, RematchPlace>();
    for (const seat of this.humanSeats()) {
      const at = this.seatDroppedAt.get(seat);
      out.set(
        seat,
        // Network audit r7 M1 (spec §25 З391): one who surrendered or went bankrupt and then pressed «На головну»
        // left on purpose too (wentHome), as on the results (rematchQuit) or with «Вийти» during play (leftSeats).
        this.rematchQuit.has(seat) || this.leftSeats.has(seat) || this.wentHome.has(seat)
          ? 'left'
          : connected.has(seat)
            ? 'here'
            : at !== undefined && now - at < graceMs
              ? 'dropped'
              : 'away',
      );
    }
    return out;
  }

  /** The seats the rematch vote counts: everyone who did not leave on purpose (rematchSets). */
  private rematchSeats(now: number = MatchRoom.now()): Set<SeatId> {
    return rematchSets(this.rematchPlaces(now)).counted;
  }

  /** #100 `game_start` for every person at the table (texts-v1 §10). */
  private reportStart(
    table: StartedTable,
    humans: readonly SeatId[],
    bots: number,
    host: HostSettings,
  ): void {
    const analytics = MatchRoom.analytics;
    if (analytics === null || this.challenge !== null) return;
    const people = humans.flatMap((seat) => {
      const p = table.participants[seat];
      const member = p?.kind === 'human' ? this.lobby.member(p.slot) : undefined;
      return p?.kind === 'human' && member !== undefined ? [{ slot: p.slot, member }] : [];
    });
    const tempo = host.noTimers
      ? 'no_timers'
      : host.learningPace
        ? 'learning'
        : host.calmPace
          ? 'calm'
          : 'normal';
    // A rematch follows a finished match: nobody in it is on a first match or still «Новий».
    const newcomer = (m: (typeof people)[number]['member']): boolean =>
      !this.isRematch && isNewcomer(m);
    for (const { slot, member } of people) {
      if (member.userId === null) continue;
      const first = newcomer(member);
      void analytics.track(member.userId, 'game_start', {
        match_id: this.roomId,
        mode: this.preset ? 'first_game' : humans.length === 1 ? 'solo' : 'room',
        humans: humans.length,
        bots,
        newbies: people.filter((x) => newcomer(x.member)).length,
        limit_min: this.setup.settings.matchLimitMin,
        tempo,
        skin_id: this.skin,
        is_host: slot === this.lobby.host,
        via_invite: this.viaCode.has(slot),
        is_first_match: first,
        is_newbie: first,
      });
    }
  }

  /** #100 `invite_first_roll`: the first roll of a friend who took a seat by «Покликати друга». */
  private reportFirstRolls(batches: readonly EventBatch[]): void {
    for (const b of batches)
      for (const e of b.events) {
        if (e.type !== 'DICE_ROLLED') continue;
        const friend = this.friendFirstRolls.get(e.payload.seat);
        if (friend === undefined) continue;
        // A substitute bot rolling for a dropped friend is not the friend's first roll.
        const p = this.seatPresence;
        if (p !== null && (p.control(e.payload.seat) !== 'human' || !p.connected(e.payload.seat)))
          continue;
        this.friendFirstRolls.delete(e.payload.seat);
        MatchRoom.analytics?.inviteFirstRoll(friend.userId, friend.inviteId);
      }
  }

  /** Issue 100 `trade_result`: to the sender of each closed offer, if a person. */
  private reportTrades(results: readonly TradeResult[]): void {
    const analytics = MatchRoom.analytics;
    if (analytics === null || this.challenge !== null || results.length === 0) return;
    const participants = this.lobby.startedTable?.participants ?? [];
    for (const r of results) {
      const p = participants[r.seat];
      const userId = p?.kind === 'human' ? (this.lobby.member(p.slot)?.userId ?? null) : null;
      if (userId === null) continue;
      void analytics.track(userId, 'trade_result', {
        match_id: this.roomId,
        source: r.source,
        counterparty: participants[r.to]?.kind === 'human' ? 'human' : 'bot',
        result: r.result,
      });
    }
  }

  /** #100 `rematch`: the vote closed (started or not), for every person of the match (only if anyone could vote). */
  private reportRematch(vote: RematchVote, connected: ReadonlySet<SeatId>, started: boolean): void {
    const analytics = MatchRoom.analytics;
    if (analytics === null) return;
    const props = {
      match_id: this.roomId,
      ready: vote.readyOf(connected).length,
      of: vote.of(connected),
      started,
    };
    for (const seat of this.humanSeats()) {
      const p = this.lobby.startedTable?.participants[seat];
      const userId = p?.kind === 'human' ? (this.lobby.member(p.slot)?.userId ?? null) : null;
      if (userId !== null) void analytics.track(userId, 'rematch', props);
    }
  }

  /** #93: the match ended; the room stays for the results and the rematch vote (60 s, longer while a vote runs). */
  private openResults(): void {
    if (this.rematch !== null) return;
    this.resultsOpenedAt = MatchRoom.now();
    this.rematch = new RematchVote(
      this.humanSeats(),
      this.resultsOpenedAt,
      MatchRoom.resultsWindowMs,
      MatchRoom.rematchWindowMs,
    );
    this.rematchStep();
    this.pollLeague(0);
    if (this.match !== null) {
      // The line is an extra of the results: a failure here must not touch the finished match. #127: in slices, a
      // moment after the results, so the other matches of this process do not wait for a whole journal's replay.
      runInSlices(roleGainSteps(this.match.journal))
        .then((gains) => {
          this.roleGain = gains;
          for (const c of this.clients) this.sendRoleGain(c);
        })
        .catch((e: unknown) => reportError('role gain', e));
    }
  }

  private sendRoleGain(client: Client): void {
    const viewer = this.viewerOf(client);
    if (this.roleGain === null || viewer?.kind !== 'seat') return;
    const amount = this.roleGain[viewer.seat] ?? 0;
    if (amount > 0) send(client, { type: 'roleGain', amount });
  }

  /** #115 decision 7: waits for the meta job's results, then tells each seat its league points («Ліга: +N»). */
  private pollLeague(attempt: number): void {
    const pointsOf = MatchRoom.leaguePoints;
    const delay = MatchRoom.leaguePollMs[attempt];
    if (pointsOf === null || delay === undefined || this.shuttingDown || this.disposed) return;
    this.leagueWake = this.clock.setTimeout(() => {
      this.leagueWake = null;
      pointsOf(this.roomId).then(
        (rows) => {
          if (rows === null) {
            this.pollLeague(attempt + 1);
            return;
          }
          const league = new Map<SeatId, number>();
          const skips = new Map<SeatId, LeagueSkipWhy>();
          const rewards = new Map<
            SeatId,
            { xp: number; level: number | null; unlocked: readonly string[] }
          >();
          const fields = new Map<SeatId, readonly string[]>();
          const byBot = new Set<SeatId>();
          for (const r of rows) {
            if (r.byBot === true) byBot.add(r.seat as SeatId);
            if (r.rewards !== undefined) rewards.set(r.seat as SeatId, r.rewards);
            if (r.fields !== undefined) fields.set(r.seat as SeatId, r.fields);
            if (r.points !== null) league.set(r.seat as SeatId, r.points);
            else if (r.skip != null) skips.set(r.seat as SeatId, r.skip);
          }
          this.leagueSkips = skips;
          this.xpByBot = byBot;
          this.rewards = rewards;
          this.fieldRewards = fields;
          this.league = league;
          for (const c of this.clients) this.sendLeague(c);
        },
        (e: unknown) => {
          console.error('league points failed', (e as Error).message);
          this.pollLeague(attempt + 1);
        },
      );
    }, delay * MatchRoom.timeScale);
  }

  private sendLeague(client: Client): void {
    const viewer = this.viewerOf(client);
    if (this.league === null || viewer?.kind !== 'seat') return;
    const points = this.league.get(viewer.seat);
    if (points !== undefined) send(client, { type: 'league', points });
    const why = this.leagueSkips.get(viewer.seat);
    if (points === undefined && why !== undefined) send(client, { type: 'leagueSkip', why });
    const got = this.rewards.get(viewer.seat);
    if (got !== undefined && got.xp > 0)
      send(client, {
        type: 'matchRewards',
        xp: Math.min(got.xp, 10_000),
        level: got.level !== null && got.level >= 2 ? got.level : null,
        unlocked: got.unlocked.slice(0, 60),
      });
    else if (this.xpByBot.has(viewer.seat)) send(client, { type: 'xpZero', why: 'byBot' });
    const fields = this.fieldRewards.get(viewer.seat);
    if (fields !== undefined && fields.length > 0)
      send(client, { type: 'fieldRewards', unlocked: fields.slice(0, 60) });
  }

  /**
   * Network audit r6 M2: a results room whose vote is decided and that nobody is in any more goes at once (it no
   * longer closes by itself when empty, autoDispose being off for the vote).
   */
  private closeEmptyResults(): void {
    const vote = this.rematch;
    if (vote === null || !vote.done || this.rematchCreating || this.clients.length > 0) return;
    if (this.match?.state.status !== 'finished' || this.shuttingDown) return;
    if (this.disposed) return;
    // A seat still within its reconnect window may come back for `rematchRoom`: look again when the window ends.
    const graceMs = MatchRoom.reconnectWindowSec * 1000;
    const now = MatchRoom.now();
    let until = 0;
    for (const at of this.seatDroppedAt.values())
      if (now - at < graceMs) until = Math.max(until, at + graceMs);
    if (until > 0) {
      this.emptyWake?.clear();
      this.emptyWake = this.clock.setTimeout(
        () => {
          this.emptyWake = null;
          this.closeEmptyResults();
        },
        Math.max(1, (until - now) * MatchRoom.timeScale),
      );
      return;
    }
    void this.disconnect();
  }
  private emptyWake: Delayed | null = null;

  /** Decides when it is time, then wakes at the next moment that matters; closes the room at the end. */
  private rematchStep(): void {
    const vote = this.rematch;
    if (vote === null || this.shuttingDown) return;
    const now = MatchRoom.now();
    if (!vote.done) {
      const { counted: connected, present } = rematchSets(this.rematchPlaces(now));
      const outcome = vote.decide(now, connected, present);
      // A start is reported once its room exists (network audit r2 N5: a failed one reopens the vote).
      // Analytics report a vote that closed with someone on the line.
      if (outcome.kind === 'none' && vote.of(present) > 0) {
        try {
          this.reportRematch(vote, connected, false);
        } catch (e) {
          reportError('analytics rematch', e);
        }
      }
      if (outcome.kind === 'start') {
        this.rematchStarting = this.startRematch(vote, outcome.ready);
      }
      // Backlog C05 (З451): the others learn that the vote lapsed, so nobody reads that it started without them.
      if (vote.lapsed) this.broadcastRematch();
    }
    this.rematchWake?.clear();
    this.rematchWake = null;
    if (vote.done) this.closeEmptyResults();
    if (vote.done && now >= vote.closeAt) {
      // The ready members must get `rematchRoom` before their sockets close.
      void (this.rematchStarting ?? Promise.resolve()).then(() => {
        // Network audit r2 N5: a rematch that failed opened a new vote; the results room stays for it.
        if (this.rematch === vote) void this.disconnect();
      });
      return;
    }
    // Who is counted no longer changes with time (only with sockets and votes, which step again themselves): wake at
    // the deadline or the close.
    const next = vote.done ? vote.closeAt : (vote.deadlineAt ?? vote.closeAt);
    this.rematchWake = this.clock.setTimeout(
      () => {
        this.rematchStep();
      },
      Math.max(1, (next - now) * MatchRoom.timeScale),
    );
  }

  private broadcastRematch(): void {
    const msg = this.rematchMessage();
    if (msg === null) return;
    for (const c of this.clients) if (this.slotBySession.has(c.sessionId)) send(c, msg);
  }

  /** The rematch count; null before the first vote. */
  private rematchMessage(): Outgoing | null {
    const vote = this.rematch;
    if (vote === null || vote.deadlineAt === null) return null;
    const connected = this.rematchSeats();
    return {
      type: 'rematch',
      // Backlog C05 (З451): a vote that lapsed (nobody who voted was there at the deadline) started nothing.
      ready: vote.lapsed ? [] : vote.readyOf(connected),
      of: vote.of(connected),
      msLeft: Math.max(0, Math.floor(vote.deadlineAt - MatchRoom.now())),
    };
  }

  /** «Реванш» (#93 decision 4): a member's vote on the results screen. */
  private onRematch(client: Client, raw: unknown): void {
    const reject = (code: RejectionCode): void =>
      send(client, { type: 'rejected', clientActionId: null, code });
    try {
      const slot = this.slotBySession.get(client.sessionId);
      if (slot === undefined || this.spectators.has(client.sessionId))
        return reject('NOT_YOUR_SEAT');
      let bucket = this.buckets.get(slot);
      if (bucket === undefined) {
        bucket = new TokenBucket(MatchRoom.now());
        this.buckets.set(slot, bucket);
      }
      if (!bucket.take(MatchRoom.now())) return reject('RATE_LIMITED');
      if (jsonBytes(raw) > MAX_FRAME_BYTES) return reject('FRAME_TOO_LARGE');
      if (!RematchCommand.safeParse(raw).success) return reject('INVALID_MESSAGE');
      const seat = this.lobby.started ? this.lobby.seatOf(slot) : null;
      const vote = this.rematch;
      if (vote === null || seat === null || this.shuttingDown) return reject('WRONG_PHASE');
      if (!vote.vote(seat, MatchRoom.now())) return reject('WRONG_PHASE');
      // Back after «На головну» and voting again: the new vote counts as any other (network audit r5 H1).
      this.rematchQuit.delete(seat);
      this.broadcastRematch();
      this.rematchStep();
    } catch (e) {
      console.error('rematch handler failed', e);
      reportError('rematch handler', e);
      reject('INTERNAL_ERROR');
    }
  }

  /**
   * #101 «Швидкі фрази»: a quick phrase or emoji of a member, broadcast to every member and spectator. Members of a
   * started match only, bankrupt ones included (decision 4); external spectators cannot send and bots have no socket.
   * One per member per 2 s; the rest are dropped with no answer (decision 2). Not journaled or stored.
   */
  private onReact(client: Client, raw: unknown): void {
    const reject = (code: RejectionCode): void =>
      send(client, { type: 'rejected', clientActionId: null, code });
    try {
      const slot = this.slotBySession.get(client.sessionId);
      if (slot === undefined || this.spectators.has(client.sessionId))
        return reject('NOT_YOUR_SEAT');
      let bucket = this.buckets.get(slot);
      if (bucket === undefined) {
        bucket = new TokenBucket(MatchRoom.now());
        this.buckets.set(slot, bucket);
      }
      if (!bucket.take(MatchRoom.now())) return reject('RATE_LIMITED');
      if (jsonBytes(raw) > MAX_FRAME_BYTES) return reject('FRAME_TOO_LARGE');
      const parsed = ReactCommand.safeParse(raw);
      if (!parsed.success) return reject('INVALID_MESSAGE');
      const seat = this.lobby.started ? this.lobby.seatOf(slot) : null;
      if (this.match === null || seat === null) return reject('WRONG_PHASE');
      if (this.shuttingDown) return;
      const now = MatchRoom.now();
      const last = this.lastReactionAt.get(slot);
      if (last !== undefined && now - last < REACTION_INTERVAL_MS) return;
      this.lastReactionAt.set(slot, now);
      const msg: Outgoing = {
        type: 'reaction',
        seat,
        id: parsed.data.id,
        at: Math.max(0, Math.floor(now)),
      };
      for (const c of this.clients) if (this.viewerOf(c) !== null) send(c, msg);
    } catch (e) {
      console.error('react handler failed', e);
      reportError('react handler', e);
      reject('INTERNAL_ERROR');
    }
  }

  /**
   * Network audit r2 N5: makes the room of a rematch in this process (also for a draining peer, through
   * `POST /internal/rematch`); resolves its id, or rejects as `matchMaker.createRoom` does.
   */
  static async createRematchHere(pending: PendingRematch): Promise<string> {
    const key = randomUUID();
    pendingRematches.set(key, pending);
    try {
      return (await matchMaker.createRoom('match', { rematch: key })).roomId;
    } finally {
      pendingRematches.delete(key);
    }
  }

  /**
   * Network audit r2 N5: makes a rematch on the server that takes new rooms while this one drains (the VPS peer slot,
   * main.ts); null = no such server, the rematch is made here.
   */
  static rematchElsewhere: ((pending: PendingRematch) => Promise<string>) | null = null;

  /** A new room with the ready members, the same settings and bots; each ready member is told where it is. */
  private async startRematch(vote: RematchVote, ready: readonly SeatId[]): Promise<void> {
    this.rematchCreating = true;
    let started = false;
    try {
      await this.createRematchRoom(ready);
      started = true;
    } catch (e) {
      console.error('rematch failed', (e as Error).message);
      this.rematchFailed();
    } finally {
      this.rematchCreating = false;
    }
    if (this.rematch === vote) this.closeEmptyResults();
    // One `rematch` event per results room: a failure that opened a new vote leaves it to that vote.
    if (this.rematch !== vote) return;
    const connected = this.rematchSeats(MatchRoom.now());
    if (vote.of(connected) === 0 && !started) return;
    try {
      this.reportRematch(vote, connected, started);
    } catch (e) {
      reportError('analytics rematch', e);
    }
  }

  /** Votes for a rematch this results room takes: the first one and the ones opened after a failure. */
  static readonly MAX_REMATCH_VOTES = 3;
  private rematchVotes = 1;
  /** The last `rematchFailed`, for a member whose socket was gone when it was sent. */
  private lastRematchFailed: { readonly kind: 'rematchFailed'; readonly again: boolean } | null =
    null;

  /**
   * Network audit r2 N5: no new room (the database or the peer slot did not answer). Every person at the table is
   * told (a count left on a screen would end in «Реванш почався без тебе»), and the vote opens again with a new results
   * window, so «Реванш» works again; after the last failure (`again: false`) the room closes as it would have.
   */
  private rematchFailed(): void {
    if (this.shuttingDown || this.disposed || this.rematchRoomFor !== null) return;
    const again = this.rematchVotes < MatchRoom.MAX_REMATCH_VOTES;
    this.lastRematchFailed = { kind: 'rematchFailed', again };
    this.notifyPeople(this.lastRematchFailed);
    if (!again) return;
    this.rematchVotes += 1;
    // Network audit r7 L3 (spec §25 З392): who went home stays gone for the new vote too (a vote of theirs counts again).
    this.rematch = new RematchVote(
      this.humanSeats(),
      MatchRoom.now(),
      MatchRoom.resultsWindowMs,
      MatchRoom.rematchWindowMs,
    );
    this.rematchStep();
  }

  private async createRematchRoom(ready: readonly SeatId[]): Promise<void> {
    const table = this.lobby.startedTable;
    if (table === null) return;
    const slots = ready.flatMap((seat) => {
      const p = table.participants[seat];
      return p?.kind === 'human' ? [p.slot] : [];
    });
    // The previous host first when ready, otherwise the first ready member (#93 decision 4).
    const host = this.lobby.host;
    slots.sort((a, b) => (a === host ? -1 : b === host ? 1 : 0));
    const members = slots.flatMap((slot) => {
      const m = this.lobby.member(slot);
      // A seat is found again by its session (#69); a member without one cannot follow.
      if (m === undefined || m.userId === null) return [];
      return [
        {
          slot,
          userId: m.userId,
          finishedMatches: m.finishedMatches,
          botLevel: m.botLevel ?? null,
        },
      ];
    });
    if (members.length === 0) return;
    // #99 «Реванш разом»: invited friends take the seats left, in the order they accepted; nobody who plays here.
    const guests = [...this.rematchGuests.values()]
      .filter((g) => !members.some((m) => m.userId === g.userId))
      .slice(0, Math.max(0, this.lobby.seats - members.length));
    const rematchHost = members[0]?.userId ?? null;
    const pending: PendingRematch = {
      seats: this.lobby.seats,
      from: this.roomId,
      ...(this.aliasScopeSet === undefined ? {} : { aliasScope: this.aliasScopeSet }),
      settings: this.startSettings,
      ...(this.skinOwner !== null && rematchHost === this.skinOwner ? { skin: this.skin } : {}),
      order: (this.lobby.startedTable?.participants ?? []).map((p) =>
        p.kind === 'human' ? (this.lobby.member(p.slot)?.userId ?? null) : null,
      ),
      members: [
        ...members.map(({ userId, finishedMatches, botLevel }) => ({
          userId,
          finishedMatches,
          botLevel,
          deviceHash: this.devices.get(userId) ?? null,
        })),
        ...guests,
      ],
    };
    // Network audit r2 N5: a draining process takes no new rooms, so the slot that takes them makes this one.
    const elsewhere = MatchRoom.rematchElsewhere;
    const roomId =
      (MatchRoom.deployDraining || MatchRoom.draining) && elsewhere !== null
        ? await elsewhere(pending)
        : await MatchRoom.createRematchHere(pending);
    if (guests.length > 0) {
      const now = MatchRoom.now();
      for (const [id, went] of rematchGuestRooms)
        if (now - went.at > REMATCH_GUEST_KEEP_MS) rematchGuestRooms.delete(id);
      rematchGuestRooms.set(this.roomId, {
        roomId,
        guests: new Set(guests.map((g) => g.userId)),
        at: now,
      });
      this.pushRematchGuests(guests, now);
    }
    const going = new Set(members.map((m) => m.slot));
    this.rematchRoomFor = { roomId, slots: going };
    for (const c of this.clients) {
      const slot = this.slotBySession.get(c.sessionId);
      if (slot !== undefined && going.has(slot)) send(c, { type: 'rematchRoom', roomId });
    }
  }

  /**
   * #120 (decision taken on Pasha's behalf): a «Реванш разом» guest whose rematch room is ready and who is not on the
   * page (no status poll in the last 10 s) gets the `rematch` push, which opens the invite link again. The nick is the
   * inviter's as this room knows it (null for 13–17, #110 decision 9).
   */
  private pushRematchGuests(guests: readonly RematchGuest[], now: number): void {
    const push = MatchRoom.push;
    if (push === null) return;
    for (const g of guests) {
      const via = this.guestVia.get(g.userId);
      if (via === undefined) continue;
      const polled = this.guestPolledAt.get(g.userId);
      if (polled !== undefined && now - polled < REMATCH_GUEST_ACTIVE_MS) continue;
      const nick = this.people.get(via.invitedBy)?.nick ?? null;
      try {
        push(g.userId, { kind: 'rematch', nick, url: `/c/${via.inviteId}` });
      } catch (e) {
        reportError('rematch push', e);
      }
    }
  }

  /**
   * C14, D243: in a match of two people, the other one surrendered or left before the XP threshold: the remaining
   * player is offered to play on against the substitute bot so the match counts. Once per match.
   */
  private maybeOfferPlayOn(): void {
    const match = this.match;
    const timers = this.timers;
    if (this.playOnOffered || match === null || timers === null) return;
    const humans = this.humanSeats();
    // Scenario audit r2 group 2 M-1: the last person of a table that had more is told too, not only of a pair.
    if (humans.length < 2) return;
    const status = (seat: SeatId): string | undefined =>
      match.state.seats.find((x) => x.seat === seat)?.status;
    const gone = humans.filter((x) => status(x) === 'surrendered' || this.leftSeats.has(x));
    const stays = humans.filter((x) => status(x) === 'active' && !this.leftSeats.has(x));
    const player = stays[0];
    if (gone.length === 0 || player === undefined || stays.length !== 1) return;
    if (timers.clockMs >= xpThresholdMs(match.state.settings.matchLimitMin)) return;
    const p = this.lobby.startedTable?.participants[player];
    if (p?.kind !== 'human') return;
    this.playOnOffered = true;
    this.playOnSeat = player;
    for (const c of this.clients) {
      if (this.slotBySession.get(c.sessionId) === p.slot)
        send(c, { type: 'playOnOffer', seq: match.state.seq });
    }
  }

  /**
   * SIGTERM (#64, D81): stop timers and bots, let the queued writes land, write a fresh snapshot (the clock moved
   * since the last action), tell the clients and close them with 4104. A waiting room just closes. Idempotent.
   */
  async prepareShutdown(): Promise<void> {
    if (this.shuttingDown) return;
    this.shuttingDown = true;
    this.leagueWake?.clear();
    this.leagueWake = null;
    this.wake?.clear();
    this.wake = null;
    const match = this.match;
    const timers = this.timers;
    if (match === null || timers === null || this.challenge !== null) {
      // Network audit r1 L2: a waiting room is not saved, nor is a challenge (З950). `serverMoving` first tells its members that a restart, not
      // the 30-min expiry, closes it (an older client still reads the expiry code as before).
      this.notifyAll({ kind: 'serverMoving' });
      await this.disconnect(ROOM_EXPIRED_CLOSE_CODE);
      return;
    }
    const writer = this.writer;
    const store = MatchRoom.persistence?.store;
    if (writer !== null && store !== undefined) {
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        writer.flush(),
        new Promise((r) => {
          timer = setTimeout(r, SHUTDOWN_FLUSH_MS);
        }),
      ]);
      clearTimeout(timer);
      timers.sync(match.state, MatchRoom.now());
      if (writer.writtenSeq === match.state.seq && store.snapshot !== undefined) {
        const ok = await store
          .snapshot(this.roomId, {
            seq: match.state.seq,
            state: match.state,
            room: this.roomSnap(timers),
          })
          .catch((e: unknown) => {
            console.error('shutdown snapshot failed', (e as Error).message);
            return false;
          });
        if (!ok) console.error(`match ${this.roomId}: shutdown snapshot not written`);
      } else {
        console.error(`match ${this.roomId}: shutting down with unwritten actions`);
      }
    }
    this.notifyAll({ kind: 'serverMoving' });
    await this.disconnect(SERVER_MOVING_CLOSE_CODE);
  }

  /** `match_seats` rows: a human seat's token hash, a bot seat's level (#62); no account ids before #69. */
  private seatRows(participants: StartedTable['participants'], botLevel: string): SeatRow[] {
    return participants.map((p, seat) => {
      if (p.kind === 'bot') return { seat, userId: null, tokenHash: null, botLevel };
      const m = this.lobby.member(p.slot);
      return {
        seat,
        userId: m?.userId ?? null,
        tokenHash: m?.tokenHash ?? null,
        botLevel: null,
        deviceHash: m?.userId == null ? null : (this.devices.get(m.userId) ?? null),
      };
    });
  }

  /**
   * The seat a rejoin takes: the session's own seat, else the seat token's (the fallback for tests and «Покликати
   * друга», D19). A seat that belongs to another user is 403, so is a session with no seat here.
   */
  private rejoinSlot(user: SeatUser | null, seatToken: string | null): number {
    if (user !== null) {
      const own = this.lobby.slotOfUser(user.userId);
      if (own !== null) return own;
    }
    const slot = seatToken === null ? null : this.lobby.slotOfToken(seatToken);
    // Scenario audit r6 group 1 L-1 (spec §25 З403): removed while away, the old seat's rejoin hears the truth.
    if (slot === null && user !== null && this.kickedUsers.has(user.userId))
      throw new ServerError(403, 'kicked');
    if (slot === null) throw new ServerError(403, user === null ? 'unknown seat token' : 'no seat');
    const owner = this.lobby.member(slot)?.userId ?? null;
    if (user !== null && owner !== null && owner !== user.userId) {
      throw new ServerError(403, 'seat of another user');
    }
    return slot;
  }

  /** Newest connection of a seat wins: older sockets of the same slot are closed (ADR 0006 §2). */
  private bind(client: Client, slot: number): void {
    this.unbindSlot(slot, client.sessionId, REPLACED_CLOSE_CODE);
    this.slotBySession.set(client.sessionId, slot);
    // D243: a member who left and came back is in the match again.
    const seat = this.lobby.started ? this.lobby.seatOf(slot) : null;
    if (seat !== null) {
      const wasLeft = this.leftSeats.delete(seat);
      this.leftAt.delete(seat);
      this.wentHome.delete(seat);
      if (wasLeft) this.saveLeft();
    }
    this.setConnected(slot, true);
  }

  /**
   * Unbinds every session of a slot but `keep`: open sockets are closed with `closeCode`, dropped ones lose their
   * reconnection window (its seat reservation is freed, and the later onLeave finds no slot).
   */
  private unbindSlot(slot: number, keep: string | null, closeCode: number): void {
    for (const [sessionId, s] of [...this.slotBySession]) {
      if (s !== slot || sessionId === keep) continue;
      this.slotBySession.delete(sessionId);
      this.clients.getById(sessionId)?.leave(closeCode);
      this.reconnections.get(sessionId)?.reject(new Error('superseded'));
    }
  }

  /** Before the start, a member still disconnected after the match window is away: the host role moves on. */
  private markAway(slot: number): void {
    this.awayWakes.delete(slot);
    const m = this.lobby.member(slot);
    if (this.lobby.started || m === undefined || m.connected) return;
    m.away = true;
    this.broadcastLobby();
    if (this.heldStart) this.resolveHeldStart();
  }

  private setConnected(slot: number, connected: boolean): void {
    const m = this.lobby.member(slot);
    if (m === undefined || m.connected === connected) return;
    m.connected = connected;
    if (!this.lobby.started) {
      if (connected) {
        this.awayWakes.get(slot)?.clear();
        this.awayWakes.delete(slot);
        m.away = false;
      }
      this.broadcastLobby();
      if (connected && this.heldStart) this.resolveHeldStart();
      return;
    }
    // #67: a drop starts the 30 s and the disconnect budget; a reconnect returns a seat taken for the drop.
    const seat = this.lobby.seatOf(slot);
    if (this.seatPresence === null || seat === null) return;
    // #68, D223: a drop of the only person pauses the match like the background; a new socket is a visible tab.
    const solo = this.solo;
    if (solo !== null) {
      const now = MatchRoom.now();
      // A rejoin resumes (spec 68 rule 3), also a pause for inactivity.
      const back = connected ? solo.activity(now) : null;
      const drop = solo.set('disconnected', !connected, now);
      this.soloChanged(back ?? drop);
    }
    // A new socket is a visible tab.
    if (connected) this.tabHidden.delete(seat);
    if (!connected) this.droppedAtTurns.set(seat, this.seatPresence.substitutedTurns(seat));
    if (connected) this.seatDroppedAt.delete(seat);
    else this.seatDroppedAt.set(seat, MatchRoom.now());
    this.seatPresence.setConnected(seat, connected, MatchRoom.now());
    if (!connected && this.leftSeats.has(seat)) this.seatPresence.leave(seat, MatchRoom.now());
    // З405: the last connected person at the table dropped, or someone came back to it.
    this.syncPause();
    this.presenceChanged();
    if (this.rematch !== null && !this.rematch.done) {
      this.broadcastRematch();
      this.rematchStep();
    }
  }

  /** Full picture for one client: the waiting room, or the welcome and its projected state. */
  private sync(client: Client): void {
    const viewer = this.viewerOf(client);
    if (viewer === null) return;
    if (this.match === null) {
      const slot = this.slotBySession.get(client.sessionId);
      if (slot !== undefined) {
        this.sendLobby(client, slot);
        this.sendLobbyDetails(client);
        send(client, { type: 'roomSkin', skin: this.skin });
        const paying = this.payingMessage();
        if (paying !== null && (paying.slots.length > 0 || paying.startInMs !== null))
          send(client, paying);
      }
      return;
    }
    this.sendWelcome(client);
    send(client, stateMessage(this.match.state, viewer));
    try {
      if (this.recentFromJournal) {
        // One replay of the whole journal (a snapshot skipped it at restore); empty if it does not replay.
        this.recentFromJournal = false;
        this.recent = keepRecent(recentEvents(this.match.journal, HISTORY_KEPT), HISTORY_KEPT);
      }
      const history = historyMessage(this.recent, this.match.state, viewer);
      if (history !== null) send(client, history);
    } catch (e) {
      console.error('history projection failed', e);
      reportError('history projection', e);
    }
    const left = this.leftSeatsMessage();
    if (left !== null) send(client, left);
    const presence = this.presenceMessage();
    if (presence !== null) send(client, presence);
    const slow = this.slowMessage();
    // З930: what a person wears and how they play stays with those at the table.
    const watcher = this.watchers.has(client.sessionId);
    if (slow.type === 'slow' && slow.seats.length > 0 && !watcher) send(client, slow);
    if (!watcher) send(client, this.appearanceMessage());
    if (viewer.kind === 'seat') {
      this.sendWatching(client);
      send(client, this.playersMessage(seatUserOf(client)?.userId ?? null));
      send(client, this.seatSlotsMessage());
      // A member back (or new) during the match: the others learn who sits there and what they wear.
      this.broadcastPlayers(client);
      this.broadcastAppearance(client);
    }
    this.sendTimers(client);
    if (this.writer?.paused === true) {
      send(client, { type: 'notice', seq: this.match.state.seq, notice: { kind: 'storagePause' } });
    }
    if (this.pause?.paused === true) {
      send(client, { type: 'notice', seq: this.match.state.seq, notice: { kind: 'soloPause' } });
    }
    // D243: an offer that came while the player was away is shown on its return, while the match runs.
    const slot = this.slotBySession.get(client.sessionId);
    if (
      this.playOnSeat !== null &&
      this.match.state.status !== 'finished' &&
      slot !== undefined &&
      this.lobby.seatOf(slot) === this.playOnSeat
    ) {
      send(client, { type: 'playOnOffer', seq: this.match.state.seq });
    }
    this.sendLeague(client);
    this.sendRoleGain(client);
    if (viewer.kind === 'seat') this.sendRematchGuests(client);
    // Network audit r2 N6: a ready member whose socket was gone when the rematch started follows it now.
    const going = this.rematchRoomFor;
    if (going !== null && slot !== undefined && going.slots.has(slot))
      send(client, { type: 'rematchRoom', roomId: going.roomId });
    // Network audit r2 N5: a member away when the rematch failed drops its old count too, then hears the new one.
    else if (this.lastRematchFailed !== null && viewer.kind === 'seat') {
      send(client, {
        type: 'notice',
        seq: this.match.state.seq,
        notice: this.lastRematchFailed,
      });
      this.broadcastRematch();
    } else if (viewer.kind === 'seat' && this.rematch?.done === false) {
      // Network audit r4 H1: a seat back on the results screen hears the running vote after its welcome (the count
      // sent when it bound came before it, and a welcome starts the screen without a vote).
      const count = this.rematchMessage();
      if (count !== null) send(client, count);
    }
  }

  private sendWelcome(client: Client): void {
    const viewer = this.viewerOf(client);
    if (viewer === null) return;
    send(client, {
      type: 'welcome',
      protocolVersion: PROTOCOL_VERSION,
      matchId: this.roomId,
      seat: viewer.kind === 'seat' ? viewer.seat : null,
      config: this.setup.config,
    });
    send(client, { type: 'build', serverBuild: MatchRoom.serverBuild });
    // #117, #119: the board the match is dealt on (spectators too).
    send(client, { type: 'roomSkin', skin: this.skin });
    if (this.botStyles.size > 0) send(client, this.botStylesMessage());
  }

  private broadcastLobby(): void {
    this.skinLapse();
    // З930: a new host has not allowed anything yet.
    if (!this.lobby.started && this.watchAllowed && this.watchHost !== this.lobby.host)
      this.watchAllowed = false;
    for (const c of this.clients) {
      const slot = this.slotBySession.get(c.sessionId);
      if (slot !== undefined) this.sendLobby(c, slot);
    }
    // Every member gets the room first, then what goes with it, so one member's extras never delay another's room.
    for (const c of this.clients) if (this.slotBySession.has(c.sessionId)) this.sendLobbyDetails(c);
  }

  private sendLobby(client: Client, slot: number): void {
    const host = this.lobby.host;
    if (host === null || this.code === null) return;
    send(client, {
      type: 'lobby',
      code: this.code,
      seats: this.lobby.seats,
      host,
      you: slot,
      members: this.lobby
        .list()
        .map((m) => ({ slot: m.slot, connected: m.connected, newcomer: isNewcomer(m) })),
      settings: this.settings.effective(this.lobby.hasNewcomer, this.lobby.list().length),
      learningAuto: this.settings.learningAuto(this.lobby.hasNewcomer),
    });
  }

  /** What goes with `lobby`: appearance and nicks by slot (#112, round-3 u4 M3) and the bots' level (#97). */
  private sendLobbyDetails(client: Client): void {
    if (this.lobby.host === null || this.code === null) return;
    send(client, this.lobbyAppearanceMessage());
    const viewer = seatUserOf(client)?.userId ?? null;
    send(client, this.lobbyNicksMessage(viewer));
    // D438: a 13–17 member learns the alias the others see, not a «Гравець N» of their own making.
    const own = viewer !== null && this.aliased.has(viewer) ? this.people.get(viewer)?.nick : null;
    if (own !== null && own !== undefined) send(client, { type: 'selfAlias', nick: own });
    // Spec §25 З900: `lobbyBotLevel` keeps its three levels (protocol 8), so an older client reads «середні»; a newer
    // one takes the level above from the message after it.
    const level = this.lobbyBotLevel();
    send(client, { type: 'lobbyBotLevel', level: level === 'expert' ? 'medium' : level });
    if (level === 'expert') send(client, { type: 'lobbyBotExpert' });
    this.sendWatching(client);
  }

  /** #97 decision 5: the level `start` will give the bots, as the members stand now. */
  private lobbyBotLevel(): BotLevel {
    if (this.challenge !== null) return this.challenge.bots;
    return this.preset ? 'easy' : roomBotLevel(this.lobby.list().map((m) => m.botLevel ?? null));
  }
}
