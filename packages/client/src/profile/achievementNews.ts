/**
 * What opened since the last visit to «Профіль» (spec 116 decision 6; З1042, D1302). Only this device remembers the visit; a
 * device without one counts the last day, so a new device does not call every old achievement new.
 */
import { deviceStorage } from '../app/storage.ts';
import type { AchievementView } from '../net/achievements.ts';

export const ACH_SEEN_KEY = 'rl.achSeen';
const FIRST_LOOK_MS = 24 * 60 * 60_000;

/** The time of the last visit; the first call on a device writes the one it starts from. */
function seenAt(now: number): number {
  const at = Number(deviceStorage().getItem(ACH_SEEN_KEY) ?? NaN);
  if (Number.isFinite(at)) return at;
  const start = now - FIRST_LOOK_MS;
  deviceStorage().setItem(ACH_SEEN_KEY, String(start));
  return start;
}

/** Ids of the achievements opened after the last visit. */
export function newAchievements(
  list: readonly AchievementView[],
  now: number = Date.now(),
): string[] {
  const seen = seenAt(now);
  return list
    .filter((a) => a.unlockedAt !== null && Date.parse(a.unlockedAt) > seen)
    .map((a) => a.id);
}

/** «Профіль» showed this list. The server's own times are kept, so the device's clock does not matter. */
export function achievementsSeen(list: readonly AchievementView[], now: number = Date.now()): void {
  const times = list.flatMap((a) => (a.unlockedAt === null ? [] : [Date.parse(a.unlockedAt)]));
  deviceStorage().setItem(ACH_SEEN_KEY, String(Math.max(seenAt(now), ...times)));
}
