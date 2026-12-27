/**
 * Scenario audit r5 group 2 L-5 (spec §25 З449): a player who left a running match with «Вийти» and opens the table's
 * link again reads that a bot plays their seat, not «Попроси друга покликати тебе», advice meant for someone who never
 * played there. Only this device knows: the code of the left match is kept here for the length of a match.
 */
const KEY = 'rollisle.leftCode';
/** A match lasts up to 60 min (D249); after twice that the code may name another room. */
const KEEP_MS = 2 * 60 * 60 * 1000;

export function rememberLeftCode(storage: Storage, code: string, now: number = Date.now()): void {
  try {
    storage.setItem(KEY, JSON.stringify({ code, at: now }));
  } catch {
    // A full or blocked storage keeps the general «Партія вже йде».
  }
}

/** Did this device leave the running match of the room `code` lately? */
export function leftCodeIs(storage: Storage, code: string, now: number = Date.now()): boolean {
  try {
    const raw = storage.getItem(KEY);
    if (raw === null) return false;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return false;
    const { code: c, at } = v as { code?: unknown; at?: unknown };
    return c === code && typeof at === 'number' && now - at >= 0 && now - at < KEEP_MS;
  } catch {
    return false;
  }
}
