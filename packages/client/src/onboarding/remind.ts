/**
 * «Нагадаємо» (#94 decision 8, D67, C20, texts-v1 §4.5): three short rule cards before the hub when the last finished
 * match on this device is 14 or more days old. Shown once per such gap: a new match starts the count again.
 */
export const LAST_MATCH_KEY = 'rl.lastMatchAt';
export const REMINDED_KEY = 'rl.remindedAt';
export const REMIND_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function read(storage: Store, key: string): number | null {
  try {
    const v = Number(storage.getItem(key) ?? NaN);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function write(storage: Store, key: string, now: number): void {
  try {
    storage.setItem(key, String(now));
  } catch {
    // Private mode: nothing to remember.
  }
}

export function shouldRemind(storage: Store, now: number): boolean {
  const last = read(storage, LAST_MATCH_KEY);
  if (last === null || now - last < REMIND_AFTER_MS) return false;
  const reminded = read(storage, REMINDED_KEY);
  return reminded === null || reminded < last;
}

/** The results screen of a player's match (not a spectator's). */
export function recordMatchEnd(storage: Store, now: number): void {
  write(storage, LAST_MATCH_KEY, now);
}

export function markReminded(storage: Store, now: number): void {
  write(storage, REMINDED_KEY, now);
}
