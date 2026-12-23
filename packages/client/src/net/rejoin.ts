/**
 * Rejoin after the server restarted or handed the match over (#64, D81, D167): the client keeps its seat and retries
 * `joinById(matchId, …)` with backoff for up to 2 minutes (10 in the waiting room). Pure apart from the injected clock and sleep.
 */
import { joinFailure } from './connection.ts';

/** 0.5 → 1 → 2 → 4 → 8 s, then 8 s (cap). */
export const REJOIN_BACKOFF_MS = [500, 1000, 2000, 4000, 8000] as const;
export const REJOIN_WINDOW_MS = 2 * 60_000;
/** The waiting room holds a dropped seat for 10 min (server LOBBY_RECONNECT_WINDOW_SEC, scenario audit r1 C-1). */
export const LOBBY_REJOIN_WINDOW_MS = 10 * 60_000;

/** Colyseus MATCHMAKE_INVALID_ROOM_ID: the new process has not rebuilt the room yet. */
const INVALID_ROOM_ID = 522;

export function rejoinDelay(attempt: number): number {
  return REJOIN_BACKOFF_MS[Math.min(attempt, REJOIN_BACKOFF_MS.length - 1)] ?? 8000;
}

/** A refusal worth another try: the room is not there yet, or the server cannot be reached. */
export function isRetryable(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === INVALID_ROOM_ID || joinFailure(e) === 'network';
}

export interface RejoinClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const realClock: RejoinClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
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
