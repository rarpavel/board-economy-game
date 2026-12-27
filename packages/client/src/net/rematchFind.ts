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
  while (deps.now() < until && deps.stopped?.() !== true) {
    const token = await deps.token().catch(() => undefined);
    if (token === null) return null;
    if (token !== undefined) {
      const r = await ask(endpoint, token);
      if (r !== null && r !== UNREACHABLE && !r.waiting && r.matchId !== finishedMatchId) {
        return r.matchId;
      }
    }
    await deps.sleep(REMATCH_FIND_EVERY_MS);
  }
  return null;
}
