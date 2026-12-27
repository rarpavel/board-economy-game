/**
 * Network audit r3 H2: a player who voted for the rematch and lost the network for long enough that the results room
 * closed meanwhile is not left on «Чекаємо»: the rematch already holds their seat. The hub's own question,
 * `GET /api/me/match`, names that match once it runs; ask it until the vote's window and a grace have passed.
 */
import { askMyReturn, UNREACHABLE } from './myMatch.ts';

/**
 * Network audit r4 H1: how long the results room stays open after the end without a vote (the server's
 * RESULTS_WINDOW_MS, kept equal in test/parity/shared-constants.test.ts).
 */
export const RESULTS_WINDOW_MS = 60_000;

/** Network audit r4 H1: a rejoin of the results room: tried until `until`, then `settle` decides the screen. */
export interface ResultsReturn {
  readonly until: number;
  readonly settle: () => void;
}

/** How long after the vote's countdown the rematch is still looked for (its start, the network coming back). */
export const REMATCH_FIND_GRACE_MS = 60_000;
export const REMATCH_FIND_EVERY_MS = 2_000;
/**
 * Network audit r4 M2: a page frozen past the deadline (a phone that slept) still asks for this long after it wakes:
 * the rematch may be running with its seat.
 */
export const REMATCH_FIND_AFTER_WAKE_MS = 10_000;
/** A pause between asks this much longer than planned means the page was frozen meanwhile. */
const FROZEN_MS = 3 * REMATCH_FIND_EVERY_MS;
/** While the server cannot be reached, the search goes on past its deadline, but not longer than this after it. */
export const REMATCH_FIND_OFFLINE_MAX_MS = 5 * 60_000;

export interface FindDeps {
  readonly token: () => Promise<string | null | undefined>;
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly ask?: typeof askMyReturn;
  /** Stop early (the player left the screen). */
  readonly stopped?: () => boolean;
}

/** The match id of the rematch that holds this session's seat, or null when none showed up by `until`. */
export async function findRematch(
  endpoint: string,
  finishedMatchId: string | null,
  until: number,
  deps: FindDeps,
): Promise<string | null> {
  const ask = deps.ask ?? askMyReturn;
  const hardEnd = Math.max(until, deps.now()) + REMATCH_FIND_OFFLINE_MAX_MS;
  // Network audit r4 M2: the search asks a while after the page wakes (it may start or go on past the deadline) and
  // after the network comes back, so a rematch that holds the seat is not missed by a phone that slept.
  let end = Math.max(until, deps.now() + REMATCH_FIND_AFTER_WAKE_MS);
  const extend = (): void => {
    end = Math.min(hardEnd, Math.max(end, deps.now() + REMATCH_FIND_AFTER_WAKE_MS));
  };
  while (deps.now() < end && deps.stopped?.() !== true) {
    const token = await deps.token().catch(() => undefined);
    if (token === null) return null;
    if (token !== undefined) {
      const r = await ask(endpoint, token);
      if (r === UNREACHABLE) extend();
      else if (r !== null && !r.waiting && r.matchId !== finishedMatchId) return r.matchId;
    }
    const before = deps.now();
    await deps.sleep(REMATCH_FIND_EVERY_MS);
    if (deps.now() - before > FROZEN_MS) extend();
  }
  return null;
}
