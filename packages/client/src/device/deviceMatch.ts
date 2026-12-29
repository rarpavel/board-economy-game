/**
 * The match on this device (spec §25 З980): what the hub and the match screen need to know without loading the code
 * that runs it (`deviceLink.ts`). The match is kept only here; nothing of it goes to the server (D1243).
 */
import { ENGINE_VERSION } from '@rollisle/engine';
import { ChallengeId } from '@rollisle/protocol';
import { isDay } from '@rollisle/protocol/day';
import { deviceStorage } from '../app/storage.ts';
import type { ChallengeKey } from '../challenges/progress.ts';

export const DEVICE_MATCH_KEY = 'rl.deviceMatch';

export const isDeviceMatch = (matchId: string): boolean => matchId.startsWith('device-');

/** What the card «Продовжити» shows of an unfinished match. */
export interface SavedDeviceMatch {
  readonly challenge: ChallengeKey | null;
  readonly round: number;
  /** З1000: the names of the people round this device; absent for a match of one. */
  readonly names?: readonly string[];
}

/** The unfinished match of this device, or null. One of other rules cannot go on, so it is not offered. */
export function savedDeviceMatch(
  storage: Pick<Storage, 'getItem'> = deviceStorage(),
): SavedDeviceMatch | null {
  try {
    const s = JSON.parse(storage.getItem(DEVICE_MATCH_KEY) ?? 'null') as {
      readonly v?: unknown;
      readonly engine?: unknown;
      readonly matchId?: unknown;
      readonly setup?: { readonly id?: unknown; readonly day?: unknown; readonly names?: unknown };
      readonly state?: { readonly round?: unknown; readonly status?: unknown };
    } | null;
    const round = s?.state?.round;
    if (
      (s?.v !== 1 && s?.v !== 2 && s?.v !== 3) ||
      s.engine !== ENGINE_VERSION ||
      typeof s.matchId !== 'string'
    )
      return null;
    if (typeof round !== 'number' || s.state?.status === 'finished') return null;
    // З1020: 3 = the challenge of a day.
    const day = s.setup?.day;
    if (s.v === 3) return isDay(day) ? { challenge: day, round } : null;
    const id = ChallengeId.safeParse(s.setup?.id);
    const names = s.setup?.names;
    return {
      challenge: id.success ? id.data : null,
      round,
      ...(Array.isArray(names) ? { names: names.filter((n) => typeof n === 'string') } : {}),
    };
  } catch {
    return null;
  }
}

/** The room skin of the unfinished match that can go on, or null. */
export function savedDeviceSkin(
  storage: Pick<Storage, 'getItem'> = deviceStorage(),
): string | null {
  if (savedDeviceMatch(storage) === null) return null;
  const s = JSON.parse(storage.getItem(DEVICE_MATCH_KEY) ?? 'null') as {
    readonly skin?: unknown;
  } | null;
  return typeof s?.skin === 'string' ? s.skin : null;
}

/** Forgets the saved match; with `matchId` only that one, so a match over in one tab leaves another tab's alone. */
export function dropDeviceMatch(
  matchId?: string,
  storage: Pick<Storage, 'getItem' | 'removeItem'> = deviceStorage(),
): void {
  if (matchId !== undefined) {
    try {
      const saved = JSON.parse(storage.getItem(DEVICE_MATCH_KEY) ?? 'null') as {
        readonly matchId?: unknown;
      } | null;
      if (saved !== null && saved.matchId !== matchId) return;
    } catch {
      // Unreadable: nobody can go on with it.
    }
  }
  storage.removeItem(DEVICE_MATCH_KEY);
}
