/**
 * Retention audit H3: «Поки тебе не було» on the hub. `GET /api/profile/last-result` answers the player's latest
 * finished match (30 days, retention audit r2 M4); the hub shows it once, only for a match this device joined and whose results it did not
 * show. Both lists live in the device's storage, newest last, a few ids each.
 */
import { deviceStorage } from '../app/storage.ts';

export interface LastResult {
  readonly matchId: string;
  readonly place: number;
  readonly xp: number;
  readonly levelTo: number | null;
  /** The match ended too early for the win, goals and achievements to count (D243; r2 M4). */
  readonly short: boolean;
  /** No XP because a bot played over half of the player's turns (r3 M1, З269): still news on the hub. */
  readonly byBot: boolean;
}

const JOINED_KEY = 'rollisle.matches.joined';
const SEEN_KEY = 'rollisle.matches.resultsSeen';
const KEEP = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseLastResult(body: unknown): LastResult | null {
  const r = ((body ?? null) as { result?: unknown } | null)?.result;
  if (typeof r !== 'object' || r === null) return null;
  const { matchId, place, xp, levelTo, short, byBot } = r as Record<string, unknown>;
  if (typeof matchId !== 'string' || !UUID.test(matchId)) return null;
  if (!Number.isInteger(place) || (place as number) < 1) return null;
  if (!Number.isInteger(xp) || (xp as number) < 0) return null;
  if (levelTo !== null && !Number.isInteger(levelTo)) return null;
  return {
    matchId,
    place: place as number,
    xp: xp as number,
    levelTo: levelTo as number | null,
    short: short === true,
    byBot: byBot === true && xp === 0,
  };
}

export async function loadLastResult(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<LastResult | null> {
  try {
    const res = await fetchFn(`${endpoint}/api/profile/last-result`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok ? parseLastResult(await res.json().catch(() => null)) : null;
  } catch {
    return null;
  }
}

function read(storage: Pick<Storage, 'getItem'>, key: string): string[] {
  try {
    const v: unknown = JSON.parse(storage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function add(storage: Pick<Storage, 'getItem' | 'setItem'>, key: string, matchId: string): void {
  const ids = read(storage, key).filter((id) => id !== matchId);
  ids.push(matchId);
  try {
    storage.setItem(key, JSON.stringify(ids.slice(-KEEP)));
  } catch {
    // Storage blocked: the card may show once more on this device.
  }
}

/** The match screen opened this match on this device. */
export function markJoined(matchId: string, storage = deviceStorage()): void {
  add(storage, JOINED_KEY, matchId);
}

/** The results of this match were shown on this device, or its hub card was dismissed. */
export function markResultSeen(matchId: string, storage = deviceStorage()): void {
  add(storage, SEEN_KEY, matchId);
}

/** The match screen of this match was open on this device: a stored seat of it was a match, not a waiting room. */
export function joinedHere(
  matchId: string,
  storage: Pick<Storage, 'getItem'> = deviceStorage(),
): boolean {
  return read(storage, JOINED_KEY).includes(matchId);
}

/** The hub tells about this result: joined here, results never shown here. */
export function isAwayResult(
  matchId: string,
  storage: Pick<Storage, 'getItem'> = deviceStorage(),
): boolean {
  return read(storage, JOINED_KEY).includes(matchId) && !read(storage, SEEN_KEY).includes(matchId);
}
