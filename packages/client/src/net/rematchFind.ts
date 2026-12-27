/**
 * Network audit r3 H2: a player who voted for the rematch and lost the network for long enough that the results room
 * closed meanwhile is not left on «Чекаємо»: the rematch already holds their seat. The hub's own question,
 * `GET /api/me/match`, names that match once it runs; ask it until the vote's window and a grace have passed.
 */
import { askMyReturn, UNREACHABLE } from './myMatch.ts';

/** How long after the vote's countdown the rematch is still looked for (its start, the network coming back). */
export const REMATCH_FIND_GRACE_MS = 60_000;
export const REMATCH_FIND_EVERY_MS = 2_000;
/**
 * Network audit r4 M2: a page frozen past the deadline (a phone that slept) still asks for this long after it wakes:
 * the rematch may be running with its seat.
 */
export const REMATCH_FIND_AFTER_WAKE_MS = 10_000;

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
  const end = Math.max(until, deps.now() + REMATCH_FIND_AFTER_WAKE_MS);
  while (deps.now() < end && deps.stopped?.() !== true) {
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
