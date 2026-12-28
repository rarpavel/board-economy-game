/**
 * Rejoin after the server restarted or handed the match over (#64, D81, D167): the client keeps its seat and retries
 * `joinById(matchId, …)` with backoff for up to 2 minutes (30 in the waiting room). Pure apart from the injected clock and sleep.
 */
import { joinFailure } from './connection.ts';

/** 0.5 → 1 → 2 → 4 → 8 s, then 8 s (cap). */
export const REJOIN_BACKOFF_MS = [500, 1000, 2000, 4000, 8000] as const;
export const REJOIN_WINDOW_MS = 2 * 60_000;
/**
 * The waiting room holds a dropped seat as long as it lives, 30 min (server LOBBY_RECONNECT_WINDOW_SEC, scenario audit
 * r1 C-1, r3 g1 H-1, З210).
 */
export const LOBBY_REJOIN_WINDOW_MS = 30 * 60_000;

/** Colyseus MATCHMAKE_INVALID_ROOM_ID: the new process has not rebuilt the room yet. */
const INVALID_ROOM_ID = 522;

export function rejoinDelay(attempt: number): number {
  return REJOIN_BACKOFF_MS[Math.min(attempt, REJOIN_BACKOFF_MS.length - 1)] ?? 8000;
}

/** A refusal worth another try: the room is not there yet, or the server cannot be reached. */
export function isRetryable(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === INVALID_ROOM_ID || joinFailure(e) === 'network';
}

/**
 * Network audit r2 N3: the refusal came from the server side (the proxy or the server answered 5xx, or 522 «room not
 * there yet»), so the server is restarting or busy; a fetch that got no answer at all is this device's network.
 */
export function serverAnswered(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === 'number' && code >= 500 && code < 600;
}

/** Network audit r2 N7, N8: the server answered that it has no such room (Colyseus 522). */
export function isRoomMissing(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === INVALID_ROOM_ID;
}

/** Network audit r2 N7, N8: this many 522 in a row, spread over `ROOM_GONE_MIN_MS`, and the room is gone for good. */
export const ROOM_GONE_AFTER = 3;
/**
 * A live match can answer 522 for a while: a routing lookup that failed once, a claim that failed on a database blip,
 * a lease (10 s) not yet passed to the new machine. So the 522s have to last longer than a lease first.
 */
export const ROOM_GONE_MIN_MS = 15_000;

/**
 * Network audit r2 N7, N8: true once the server has kept saying it has no such room. Never after `serverMoving`: the
 * old server answers 522 while its other rooms flush (up to 40 s), and the match comes back on the new one.
 */
export function roomGoneTracker(serverSaid: boolean): (e: unknown, now: number) => boolean {
  let first: number | null = null;
  let count = 0;
  return (e, now) => {
    if (serverSaid || !isRoomMissing(e)) {
      first = null;
      count = 0;
      return false;
    }
    first ??= now;
    count += 1;
    return count >= ROOM_GONE_AFTER && now - first >= ROOM_GONE_MIN_MS;
  };
}

/**
 * The hub notice for a waiting room the rejoin found gone. It holds a dropped seat as long as it lives (З210), so with
 * no sign of a restart it closed after its 30 minutes while this player was away (scenario audit r3 g1 H-1).
 */
export function lobbyGoneNotice(serverSideSeen: boolean): 'serverRestarted' | 'expired' {
  return serverSideSeen ? 'serverRestarted' : 'expired';
}

/**
 * Backlog C15, D08 (spec §25 З459): the server says its «no such room» is for a match that has ended for good (an
 * older server never does; the 15 s rule above still covers it).
 */
export function isMatchEnded(e: unknown): boolean {
  return isRoomMissing(e) && (e as { message?: unknown } | null)?.message === 'match ended';
}

/**
 * Lobby crash (spec §25 З512): the server says its «no such room» is for a waiting room lost with a server crash (an
 * older server never does; the 15 s rule above still covers it).
 */
export function isLobbyLost(e: unknown): boolean {
  return isRoomMissing(e) && (e as { message?: unknown } | null)?.message === 'lobby lost';
}

/** The rejoin's final «room gone» (joinFailure: 410 → roomGone; not retried). */
export class RoomGoneError extends Error {
  readonly code = 410;
  /** З459: the server said the match ended (a waiting room seat too: it started and ended without this player). */
  readonly ended: boolean;
  constructor(ended = false) {
    super('room gone');
    this.ended = ended;
  }
}

export interface RejoinClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const realClock: RejoinClock = {
  now: () => Date.now(),
  // Network audit r2 L1: the network coming back ends the wait, so the next try does not sit out a backoff.
  sleep: (ms) =>
    new Promise((r) => {
      const done = (): void => {
        clearTimeout(timer);
        window.removeEventListener('online', done);
        r();
      };
      const timer = setTimeout(done, ms);
      window.addEventListener('online', done);
    }),
};

/**
 * Calls `attempt` until it succeeds, a refusal is final (thrown), the window passes (null) or `cancelled()` says
 * stop (null).
 */
export async function rejoinWithBackoff<T>(
  attempt: () => Promise<T>,
  cancelled: () => boolean,
  clock: RejoinClock = realClock,
  windowMs: number = REJOIN_WINDOW_MS,
): Promise<T | null> {
  const until = clock.now() + windowMs;
  for (let i = 0; ; i++) {
    await clock.sleep(rejoinDelay(i));
    if (cancelled()) return null;
    try {
      return await attempt();
    } catch (e) {
      if (!isRetryable(e)) throw e;
    }
    if (clock.now() >= until || cancelled()) return null;
  }
}
