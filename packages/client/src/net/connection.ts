/**
 * Connection to the match room (ADR 0006): create, join by code, rejoin with the stored seat token. Every join
 * carries the guest's session token (#69) as the Colyseus auth token; the room binds the seat to that user. Every server
 * message passes the protocol schema before the UI sees it (AGENTS.md: Zod for every room message).
 */
import { watchSilence, type SilenceWatch } from './silence.ts';
import type { Client, Room } from '@colyseus/sdk';
import { roomSdk } from './roomSdk.ts';
import {
  ACTION_MESSAGE,
  ActionEnvelope,
  ClientIntent,
  HOST_MESSAGE,
  HostCommand,
  KICKED_CLOSE_CODE,
  MOVED_CLOSE_CODE,
  PAYING_RELEASED_CLOSE_CODE,
  SERVER_MOVING_CLOSE_CODE,
  PROTOCOL_VERSION,
  REMATCH_MESSAGE,
  RematchCommand,
  REPLACED_CLOSE_CODE,
  ROOM_EXPIRED_CLOSE_CODE,
  RoomCode,
  SEAT_MESSAGE,
  SeatCommand,
  ServerMessage,
  REACT_MESSAGE,
  ReactCommand,
  type ReactionId,
  type ChallengeId,
} from '@rollisle/protocol';
import { markChallengeMatch } from '../challenges/progress.ts';
import { hintsOn } from '../settings/hints.ts';

/** A Colyseus client that sends the guest session token with matchmaking and the socket (#69). */
export async function roomClient(endpoint: string, sessionToken: string | null): Promise<Client> {
  const { Client } = await roomSdk();
  const client = new Client(endpoint);
  if (sessionToken !== null) client.auth.token = sessionToken;
  return client;
}

/** Colyseus room name (server `MATCH_ROOM`). */
export const MATCH_ROOM = 'match';

/** Every server message type; the record makes the compiler flag a type added to the protocol. */
export const MESSAGE_TYPES: Record<ServerMessage['type'], true> = {
  joined: true,
  lobby: true,
  welcome: true,
  build: true,
  hint: true,
  state: true,
  presence: true,
  events: true,
  timers: true,
  zapasRun: true,
  leftSeats: true,
  history: true,
  notice: true,
  rematch: true,
  rematchRoom: true,
  rematchGuests: true,
  playOnOffer: true,
  reaction: true,
  players: true,
  seatSlots: true,
  paying: true,
  roomSkin: true,
  league: true,
  leagueSkip: true,
  matchRewards: true,
  xpZero: true,
  fieldRewards: true,
  roleGain: true,
  slow: true,
  lobbyAppearance: true,
  lobbyNicks: true,
  selfAlias: true,
  lobbyBotLevel: true,
  lobbyBotExpert: true,
  botStyles: true,
  appearance: true,
  watching: true,
  watchSeats: true,
  accepted: true,
  rejected: true,
};

/** Why a join or the room ended, mapped to a screen notice. */
export type RoomEnd =
  | 'kicked'
  | 'expired'
  | 'replaced'
  | 'codeInvalid'
  | 'roomFull'
  /** Scenario audit r3 g1 M-3: full, but under five seats, so the host can add one (З111). */
  | 'roomFullAsk'
  | 'roomGone'
  | 'versionMismatch'
  /** #70: too many attempts from this address for now (HTTP 429). */
  | 'rateLimited'
  /** Scenario audit r2 group 1 M-2 review: the guest sign-in's hourly or daily limit for this address, not 10 min. */
  | 'guestLimited'
  /** issue 99 «Покликати друга»: the `/c/` link is used, expired, or its seat or match moved on. */
  | 'inviteGone'
  /** Scenario audit r5 g1 M-2: a friend's link in a new tab while this session's match runs: it waits for the end. */
  | 'linkAfterMatch'
  /** Scenario audit r7 group 3 L-2 (spec §25 З446): the link leads into the match this session already plays. */
  | 'linkSameMatch'
  /** Issue 237 (D208): the match started without this member, who was still paying after 2 min. */
  | 'payingReleased'
  /** A code join after the room's match started (HTTP 409 «match started»): «Партія вже йде». */
  | 'matchStarted'
  /** Scenario audit r3 g1 M-4: started, and no bot seat a friend can call them into now: only the rematch is left. */
  | 'matchStartedRematch'
  /** Scenario audit r5 g2 L-5 (З449): «started», for the match this device left with «Вийти» (net/leftMatch.ts). */
  | 'matchLeft'
  /**
   * Network audit r1 L2: the server restarted and closed the waiting room (it is not saved): the room's `serverMoving`
   * notice came before its close (App, `restartedReason`).
   */
  | 'serverRestarted'
  /** Safety audit r1 H2 (D313): moderation suspended this account for a while (HTTP 403 «suspended»). */
  | 'suspended'
  /**
   * Network audit r2 L4: the server answered 503 to a new room or a code join (storage down or a deploy draining
   * this server). Only the hub says it; rejoins treat it as `network` and try again.
   */
  | 'serverBusy'
  /** З880: the server holds as many matches as it can and takes no new one (503 «server full»). */
  | 'serverFull'
  | 'network';

export function serverEndpoint(env: string | undefined, location: Location): string {
  if (env !== undefined && env !== '') return env;
  const scheme = location.protocol === 'https:' ? 'https' : 'http';
  return `${scheme}://${location.hostname}:2567`;
}

/** Join refusals of the match room (packages/server match-room.ts) and Colyseus matchmaking. */
export function joinFailure(e: unknown): RoomEnd {
  const code = (e as { code?: unknown } | null)?.code;
  switch (code) {
    case 426:
      return 'versionMismatch';
    case 429:
      return String((e as { message?: unknown }).message).includes('guest sign-in')
        ? 'guestLimited'
        : 'rateLimited';
    case 403:
      if (String((e as { message?: unknown }).message).includes('invite unavailable'))
        return 'inviteGone';
      if (String((e as { message?: unknown }).message) === 'suspended') return 'suspended';
      // D275: the host removed this player from the waiting room; the code does not bring them back.
      if (String((e as { message?: unknown }).message) === 'kicked') return 'kicked';
      // «room is full» and «unknown seat token» are both 403; a rejoin with a bad token reads as a gone room.
      if (String((e as { message?: unknown }).message).includes('add a seat')) return 'roomFullAsk';
      return String((e as { message?: unknown }).message).includes('full')
        ? 'roomFull'
        : 'roomGone';
    case 409:
      if (String((e as { message?: unknown }).message).includes('rematch only'))
        return 'matchStartedRematch';
      return String((e as { message?: unknown }).message).includes('match started')
        ? 'matchStarted'
        : 'network';
    // A code of a room that ended on the server lately (scenario audit r1 H-3): «Цієї кімнати вже немає».
    case 410:
      return 'roomGone';
    case 404:
    case 521: // MATCHMAKE_INVALID_CRITERIA: no waiting room with this code.
      return 'codeInvalid';
    case 400:
    case 522: // MATCHMAKE_INVALID_ROOM_ID
    case 524: // MATCHMAKE_EXPIRED
      return 'roomGone';
    default:
      return 'network';
  }
}

/**
 * The notice of a hub action that failed: as `joinFailure`, but the room's «storage unavailable» (503 to a new room or
 * a code join) is the server that cannot start a game right now, not this device's network (network audit r2 L4).
 * Other 503s («auth unavailable», «match server unavailable») also come to rejoins of a match in play: those stay
 * «Немає зв'язку».
 */
export function hubFailure(e: unknown): RoomEnd {
  const failure = joinFailure(e);
  const err = e as { code?: unknown; message?: unknown } | null;
  if (err?.code === 503 && err.message === 'server full') return 'serverFull';
  return failure === 'network' && err?.code === 503 && err.message === 'storage unavailable'
    ? 'serverBusy'
    : failure;
}

/**
 * Network audit r3 L2: a new room or a code join (not a seat coming back) refused with «auth unavailable» is the same
 * server that cannot start a game (its database is down), not this device's network.
 */
export function newRoomFailure(e: unknown): RoomEnd {
  const err = e as { code?: unknown; message?: unknown } | null;
  return err?.code === 503 && err.message === 'auth unavailable' ? 'serverBusy' : hubFailure(e);
}

/** Network audit r1 L2: an expiry close that came after the room's `serverMoving` notice was a restart, not expiry. */
export function restartedReason(reason: RoomEnd, movingNoticed: boolean): RoomEnd {
  return reason === 'expired' && movingNoticed ? 'serverRestarted' : reason;
}

export function leaveReason(code: number): RoomEnd {
  switch (code) {
    case KICKED_CLOSE_CODE:
      return 'kicked';
    case ROOM_EXPIRED_CLOSE_CODE:
      return 'expired';
    case REPLACED_CLOSE_CODE:
      return 'replaced';
    case PAYING_RELEASED_CLOSE_CODE:
      return 'payingReleased';
    // The match moved to another server (#63) or the server is restarting (#64): the match is saved, the seat is
    // kept and the client rejoins with backoff.
    case MOVED_CLOSE_CODE:
    case SERVER_MOVING_CLOSE_CODE:
      return 'network';
    default:
      return 'network';
  }
}

/** Seat of this tab, kept for a reload (ADR 0006 §2). Per tab, so two tabs are two players. */
export interface StoredSeat {
  readonly matchId: string;
  /** Null after a rematch (#93): the new room knows this player by session (#69), and no `joined` comes. */
  readonly seatToken: string | null;
}

const SEAT_KEY = 'rollisle.seat';

export function loadSeat(storage: Storage): StoredSeat | null {
  try {
    const raw: unknown = JSON.parse(storage.getItem(SEAT_KEY) ?? 'null');
    const r = raw as Partial<StoredSeat> | null;
    if (
      typeof r?.matchId === 'string' &&
      (typeof r.seatToken === 'string' || r.seatToken === null)
    ) {
      return { matchId: r.matchId, seatToken: r.seatToken };
    }
  } catch {
    // Corrupt value: treat as none.
  }
  return null;
}

const FIRST_GAME_KEY = 'rl.firstGameMatch';

/**
 * The room sends no first game flag (#95): the tab keeps which match was created with the preset, so the role card,
 * the goal card, the debt tip and the first game results survive a reload.
 */
export function markFirstGame(storage: Pick<Storage, 'setItem'>, matchId: string): void {
  try {
    storage.setItem(FIRST_GAME_KEY, matchId);
  } catch {
    // Storage blocked: the first game cards stay until a reload.
  }
}

export function isFirstGame(storage: Pick<Storage, 'getItem'>, matchId: string): boolean {
  try {
    return storage.getItem(FIRST_GAME_KEY) === matchId;
  } catch {
    return false;
  }
}

export function saveSeat(storage: Storage, seat: StoredSeat | null): void {
  if (seat === null) storage.removeItem(SEAT_KEY);
  else {
    storage.setItem(SEAT_KEY, JSON.stringify(seat));
    noteLastMatch(storage, seat.matchId);
  }
}

/** The last match of this tab, also after its seat is gone: «Повідомити про проблему» names it (spec §25 З670). */
const LAST_MATCH_KEY = 'rollisle.lastMatch';

/** A match on this device has no seat to store, but a report made in it is about it (З943). */
export function noteLastMatch(storage: Pick<Storage, 'setItem'>, matchId: string): void {
  storage.setItem(LAST_MATCH_KEY, matchId);
}

export function lastMatchId(storage: Pick<Storage, 'getItem'>): string | null {
  return storage.getItem(LAST_MATCH_KEY);
}

/** The SDK's MAY_TRY_RECONNECT: a close with this code is a drop, not a leave. */
const DROP_CLOSE_CODE = 4010;

/** SDK in-place reconnect tries after a drop mid match, before the rejoin by seat takes over. */
export const MATCH_RECONNECT_TRIES = 5;

export interface RoomHandlers {
  readonly onMessage: (msg: ServerMessage) => void;
  readonly onLeave: (reason: RoomEnd) => void;
  readonly onDrop: () => void;
  readonly onReconnect: () => void;
}

/** The room's socket is open and not in the SDK's reconnect: a message sent now is not held for later. */
export function socketLive(room: {
  readonly connection?: { readonly isOpen?: boolean } | undefined;
  readonly reconnection: { readonly isReconnecting: boolean };
}): boolean {
  return room.connection?.isOpen === true && !room.reconnection.isReconnecting;
}

/** What the app does with a match, wherever it runs: in a room (`RoomConnection`) or on this device (З980). */
export interface MatchLink {
  readonly matchId: string;
  shortenReconnect(): void;
  sendAction(seatId: number, action: ClientIntent, clientActionId?: string): string;
  sendHost(cmd: HostCommand): void;
  tapHost(cmd: HostCommand): boolean;
  sendSeat(cmd: SeatCommand): void;
  sendReact(id: ReactionId): void;
  sendRematch(): void;
  leave(): Promise<void>;
}

export class RoomConnection implements MatchLink {
  /** Set by `leave()`: the close that follows is ours and is not reported. */
  private leaving = false;

  private readonly room: Room;
  private readonly storage: Storage;
  /** Network audit r1 M2: drops a socket that went silent without a close. */
  private silence: SilenceWatch | null = null;

  // No parameter properties: the repo builds with erasableSyntaxOnly (plain Node 22 type stripping).
  private constructor(room: Room, storage: Storage) {
    this.room = room;
    this.storage = storage;
  }

  get matchId(): string {
    return this.room.roomId;
  }

  /**
   * In a match the seat outlives a dead server (#64, D81): the app's own rejoin by seat token restores it and shows
   * «Сервер оновлюється, годинник стоїть». So a drop mid match tries the SDK's in-place reconnect only briefly
   * (≈6 s: 0.2 + 0.4 + 0.8 + 1.6 + 3.2), not its default 15 tries (≈1 min) before the restore can start.
   */
  shortenReconnect(): void {
    this.room.reconnection.maxRetries = MATCH_RECONNECT_TRIES;
  }

  static async create(
    endpoint: string,
    seats: number,
    limitMin: number | null,
    storage: Storage,
    handlers: RoomHandlers,
    sessionToken: string | null = null,
  ): Promise<RoomConnection> {
    const client = await roomClient(endpoint, sessionToken);
    const room = await client.create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats,
      ...(limitMin === null ? {} : { limitMin }),
      hints: hintsOn(),
    });
    return RoomConnection.attach(room, storage, handlers);
  }

  /**
   * «Перша гра» (#95 decision 1): the room fixes 4 seats, 20 min, no timers, mandatory hints and the Builder; `seats`
   * is required by the schema and ignored. A 400 means this account already had its first game.
   */
  static async createFirstGame(
    endpoint: string,
    storage: Storage,
    handlers: RoomHandlers,
    sessionToken: string | null = null,
  ): Promise<RoomConnection> {
    const client = await roomClient(endpoint, sessionToken);
    const room = await client.create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 4,
      preset: 'firstGame',
    });
    markFirstGame(storage, room.roomId);
    return RoomConnection.attach(room, storage, handlers);
  }

  /**
   * «Випробування» (spec §25 З950): the room lays the table and picks the bots by the id, and starts itself on join.
   */
  static async createChallenge(
    endpoint: string,
    id: ChallengeId,
    storage: Storage,
    handlers: RoomHandlers,
    sessionToken: string | null = null,
  ): Promise<RoomConnection> {
    const client = await roomClient(endpoint, sessionToken);
    const room = await client.create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      challenge: id,
      hints: hintsOn(),
    });
    markChallengeMatch(room.roomId, id);
    return RoomConnection.attach(room, storage, handlers);
  }

  static async joinByCode(
    endpoint: string,
    code: string,
    storage: Storage,
    handlers: RoomHandlers,
    sessionToken: string | null = null,
  ): Promise<RoomConnection> {
    const client = await roomClient(endpoint, sessionToken);
    const room = await client.join(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      code,
      hints: hintsOn(),
    });
    return RoomConnection.attach(room, storage, handlers);
  }

  static async rejoin(
    endpoint: string,
    seat: StoredSeat,
    storage: Storage,
    handlers: RoomHandlers,
    sessionToken: string | null = null,
  ): Promise<RoomConnection> {
    const client = await roomClient(endpoint, sessionToken);
    const room = await client.joinById(seat.matchId, {
      protocolVersion: PROTOCOL_VERSION,
      matchId: seat.matchId,
      ...(seat.seatToken === null ? {} : { seatToken: seat.seatToken }),
      hints: hintsOn(),
    });
    return RoomConnection.attach(room, storage, handlers);
  }

  /**
   * «Покликати друга» (issue 99 decision 4): joins a running match with a `call_friend` invite; the room gives this
   * session the bot's seat and sends `joined` with the seat token, kept for a reload like any first join.
   */
  static async joinCalled(
    endpoint: string,
    matchId: string,
    invite: string,
    storage: Storage,
    handlers: RoomHandlers,
    sessionToken: string | null = null,
  ): Promise<RoomConnection> {
    const client = await roomClient(endpoint, sessionToken);
    const room = await client.joinById(matchId, {
      protocolVersion: PROTOCOL_VERSION,
      matchId,
      invite,
      hints: hintsOn(),
    });
    return RoomConnection.attach(room, storage, handlers);
  }

  /**
   * Follows a rematch (#93 decision 4): the new room already holds a seat for this player's session (#69), so the
   * join names only the room. `wanted` false once the join lands (З463: the player went elsewhere meanwhile): the
   * socket closes like a drop, so the room keeps the seat, and the seat stored for where they went is not touched.
   */
  static async joinRematch(
    endpoint: string,
    roomId: string,
    storage: Storage,
    handlers: RoomHandlers,
    sessionToken: string | null = null,
    wanted: () => boolean = () => true,
  ): Promise<RoomConnection> {
    const client = await roomClient(endpoint, sessionToken);
    const room = await client.joinById(roomId, {
      protocolVersion: PROTOCOL_VERSION,
      matchId: roomId,
      hints: hintsOn(),
    });
    if (!wanted()) {
      room.reconnection.enabled = false;
      void room.leave(false);
      throw new Error('join no longer wanted');
    }
    // A join by session gets no `joined`: keep the room for a reload or a rejoin by the same session.
    saveSeat(storage, { matchId: roomId, seatToken: null });
    return RoomConnection.attach(room, storage, handlers);
  }

  private static attach(room: Room, storage: Storage, h: RoomHandlers): RoomConnection {
    const conn = new RoomConnection(room, storage);
    for (const type of Object.keys(MESSAGE_TYPES)) {
      room.onMessage(type, (raw: unknown) => {
        conn.silence?.heard();
        // After `leave()` (a rematch moves on) late messages of this room must not reach the next one's view.
        if (conn.leaving) return;
        const parsed = ServerMessage.safeParse(raw);
        if (!parsed.success) {
          console.warn(`dropped a malformed ${type} message`, parsed.error.issues);
          return;
        }
        const msg = parsed.data;
        // The token comes once (ADR 0006); keep it for a reload of this tab.
        if (msg.type === 'joined') {
          saveSeat(storage, { matchId: msg.matchId, seatToken: msg.seatToken });
        }
        h.onMessage(msg);
      });
    }
    conn.silence = watchSilence({
      // A reconnect attempt waits for the server to let the old socket go: that wait is not silence.
      isOpen: () => room.connection?.isOpen === true && !room.reconnection.isReconnecting,
      ping: (answered) => room.ping(() => answered()),
      // 4010 = MAY_TRY_RECONNECT: the SDK reports the drop at once and reconnects in place.
      drop: () => room.connection?.close(DROP_CLOSE_CODE, 'silent'),
    });
    room.onDrop(() => h.onDrop());
    room.onReconnect(() => {
      conn.silence?.heard();
      h.onReconnect();
    });
    room.onLeave((code: number) => {
      conn.silence?.stop();
      if (conn.leaving) return;
      const reason = leaveReason(code);
      // Only a lost network keeps the seat for a later rejoin.
      if (reason !== 'network') saveSeat(storage, null);
      h.onLeave(reason);
    });
    return conn;
  }

  /**
   * Sends a player intent (ADR 0003 §2). Each call gets a new id; a repeat of the same intent after a lost answer
   * reuses the id it got, so the room applies it once (D18).
   */
  sendAction(
    seatId: number,
    action: ClientIntent,
    clientActionId: string = crypto.randomUUID(),
  ): string {
    this.room.send(ACTION_MESSAGE, ActionEnvelope.parse({ clientActionId, seatId, action }));
    return clientActionId;
  }

  /** A host command the app sends by itself (the solo start): the SDK holds it over a short drop. */
  sendHost(cmd: HostCommand): void {
    this.room.send(HOST_MESSAGE, HostCommand.parse(cmd));
  }

  /**
   * Scenario audit r6 group 1 M-1 (spec §25 З402): a host command the host tapped is sent only while the socket is
   * up. The SDK would queue one tapped offline and deliver it on the reconnect, so a «Старт» tapped without a network
   * started the match 25–50 s later by itself, with a table the host no longer saw. Offline the tap does nothing (the
   * banner says why). False when it was not sent.
   */
  tapHost(cmd: HostCommand): boolean {
    if (!socketLive(this.room)) return false;
    this.room.send(HOST_MESSAGE, HostCommand.parse(cmd));
    return true;
  }

  /** A word about one's own seat (#67 «Я тут», #68 tab state and «Продовжити»). */
  sendSeat(cmd: SeatCommand): void {
    this.room.send(SEAT_MESSAGE, SeatCommand.parse(cmd));
  }

  /** «Реванш» on the results screen (#93 decision 4). */
  /** issue 101: a quick phrase or emoji; the room drops one sent within 2 s of the last, with no answer. */
  sendReact(id: ReactionId): void {
    this.room.send(REACT_MESSAGE, ReactCommand.parse({ type: 'react', id }));
  }

  sendRematch(): void {
    this.room.send(REMATCH_MESSAGE, RematchCommand.parse({ type: 'rematch' }));
  }

  /** Leaves on purpose: the seat is given up (D86: a member who leaves before the start frees the slot). */
  async leave(): Promise<void> {
    this.leaving = true;
    this.silence?.stop();
    saveSeat(this.storage, null);
    await this.room.leave(true);
  }
}

/** Normalises a typed code: upper case, no spaces; null when it cannot be a room code (D86). */
/**
 * Scenario audit r2 group 1 M-1 review: a Ukrainian keyboard types Cyrillic letters that look like the code's Latin
 * ones (Р, К, Н…); they mean the same letter.
 */
const LOOKALIKES: Readonly<Record<string, string>> = {
  А: 'A',
  В: 'B',
  С: 'C',
  Е: 'E',
  Н: 'H',
  К: 'K',
  М: 'M',
  Р: 'P',
  Т: 'T',
  Х: 'X',
  У: 'Y',
};

/** The code as typed: no spaces, upper case, Cyrillic look-alikes as their Latin letter. */
export function codeChars(input: string): string {
  return [...input.replace(/\s+/g, '').toUpperCase()].map((c) => LOOKALIKES[c] ?? c).join('');
}

export function normaliseCode(input: string): string | null {
  const code = codeChars(input);
  return RoomCode.safeParse(code).success ? code : null;
}

/** Code from an invite link `?room=CODE`. */
export function codeFromUrl(search: string): string | null {
  const raw = new URLSearchParams(search).get('room');
  return raw === null ? null : normaliseCode(raw);
}

export function inviteLink(location: Pick<Location, 'origin' | 'pathname'>, code: string): string {
  return `${location.origin}${location.pathname}?room=${code}`;
}
