/**
 * «Випробування» on this device (spec §25 З950, D1213): which ones are passed, kept only here (nothing goes to the
 * server), and which challenge a match is, so its goal survives a reload.
 */
import { ChallengeId } from '@rollisle/protocol';
import { deviceStorage, tabStorage } from '../app/storage.ts';

export const CHALLENGES_PASSED_KEY = 'rl.challengesPassed';
const MATCH_KEY = 'rl.challengeMatch';

/** How many there are, for the hub, which does not load their tables. */
export const CHALLENGE_COUNT = ChallengeId.options.length;

/** Ids passed on this device; an unreadable value counts as none. */
export function passedChallenges(
  storage: Pick<Storage, 'getItem'> = deviceStorage(),
): readonly ChallengeId[] {
  try {
    const v: unknown = JSON.parse(storage.getItem(CHALLENGES_PASSED_KEY) ?? '[]');
    return Array.isArray(v) ? ChallengeId.options.filter((id) => v.includes(id)) : [];
  } catch {
    return [];
  }
}

export function markChallengePassed(
  id: ChallengeId,
  storage: Pick<Storage, 'getItem' | 'setItem'> = deviceStorage(),
): void {
  try {
    storage.setItem(
      CHALLENGES_PASSED_KEY,
      JSON.stringify([...new Set([...passedChallenges(storage), id])]),
    );
  } catch {
    // Storage blocked: the mark is not kept.
  }
}

/**
 * The room does not say it is a challenge: the browser remembers the match it created as one. In the tab, so that two
 * tabs do not mix, and on the device, for a return from a new tab or after the app was closed.
 */
export function markChallengeMatch(matchId: string, id: ChallengeId): void {
  for (const storage of [tabStorage(), deviceStorage()])
    try {
      storage.setItem(MATCH_KEY, JSON.stringify({ matchId, id }));
    } catch {
      // Storage blocked: the goal line stays away; the match itself plays on.
    }
}

export function challengeOfMatch(matchId: string): ChallengeId | null {
  return markedIn(tabStorage(), matchId) ?? markedIn(deviceStorage(), matchId);
}

function markedIn(storage: Pick<Storage, 'getItem'>, matchId: string): ChallengeId | null {
  try {
    const v = JSON.parse(storage.getItem(MATCH_KEY) ?? 'null') as {
      matchId?: unknown;
      id?: unknown;
    } | null;
    if (v === null || v.matchId !== matchId) return null;
    const id = ChallengeId.safeParse(v.id);
    return id.success ? id.data : null;
  } catch {
    return null;
  }
}
