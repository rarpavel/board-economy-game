/**
 * Retention audit H3: «Поки тебе не було» on the hub. `GET /api/profile/last-result` answers the player's latest
 * finished match (30 days, retention audit r2 M4); the hub shows it once, only for a match this device joined and whose results it did not
 * show. Both lists live in the device's storage, newest last, a few ids each.
 */
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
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
  /** XP came at ×0.6: the 4th or later bots-only match of the day (retention r3 L7, З443). */
  readonly botsCut: boolean;
}

const JOINED_KEY = 'rollisle.matches.joined';
const SEEN_KEY = 'rollisle.matches.resultsSeen';
/** Backlog C15 (З455): waiting rooms this device sat in (room id = match id). */
const WAITED_KEY = 'rollisle.matches.waited';
/** З633: matches that started here from a waiting room with a newcomer. */
const NEWCOMER_KEY = 'rollisle.matches.newcomer';
const KEEP = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseLastResult(body: unknown): LastResult | null {
  const r = ((body ?? null) as { result?: unknown } | null)?.result;
  if (typeof r !== 'object' || r === null) return null;
  const { matchId, place, xp, levelTo, short, byBot, botsCut } = r as Record<string, unknown>;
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
    botsCut: botsCut === true && (xp as number) > 0,
  };
}

/** Backlog C09, C18 (З456, З458): why a match was closed without a result: an update stopped it, or nobody played. */
export type ClosedWhy = 'update' | 'idle';

/**
 * Backlog C09, C18 (З456, З458): the player's match closed without a result, newer than the result; an older server:
 * null. A server before З458 sends no reason: it told only matches an update stopped.
 */
export function parseCancelled(body: unknown): { matchId: string; why: ClosedWhy } | null {
  const c = ((body ?? null) as { cancelled?: unknown } | null)?.cancelled;
  if (typeof c !== 'object' || c === null) return null;
  const { matchId, why } = c as { matchId?: unknown; why?: unknown };
  if (typeof matchId !== 'string' || !UUID.test(matchId)) return null;
  return { matchId, why: why === 'idle' ? 'idle' : 'update' };
}

/**
 * The latest result. Backlog C09, C18 (З456, З458): `onCancelled` hears of a later match closed without a result (an
 * older server never says). Any failure reads as neither.
 */
export async function loadLastResult(
  endpoint: string,
  token: string,
  fetchFn: typeof fetch = fetch,
  onCancelled?: (matchId: string, why: ClosedWhy) => void,
): Promise<LastResult | null> {
  try {
    const res = await fetchFn(`${endpoint}/api/profile/last-result`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const body: unknown = await res.json().catch(() => null);
    const cancelled = parseCancelled(body);
    if (cancelled !== null) onCancelled?.(cancelled.matchId, cancelled.why);
    return parseLastResult(body);
  } catch {
    return null;
  }
}

/**
 * Retention audit r3 L7 (spec §25 З443): whether this finished match's XP was cut to ×0.6 as the 4th or later
 * bots-only match of the day, read once the room has sent its rewards (the meta job has written the result by then).
 */
export async function botsCutOf(matchId: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  const token = await TOKENS.get();
  if (token === null) return false;
  const last = await loadLastResult(ENDPOINT, token, fetchFn);
  return last !== null && last.matchId === matchId && last.botsCut;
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

/** Backlog C15 (З455): this device sat in this match's waiting room. */
export function markWaited(matchId: string, storage = deviceStorage()): void {
  add(storage, WAITED_KEY, matchId);
}

/** З633: this match started from a waiting room with a newcomer; only the lobby says so, and a rejoin has none. */
export function markNewcomerRoom(matchId: string, storage = deviceStorage()): void {
  add(storage, NEWCOMER_KEY, matchId);
}

export function wasNewcomerRoom(
  matchId: string,
  storage: Pick<Storage, 'getItem'> = deviceStorage(),
): boolean {
  return read(storage, NEWCOMER_KEY).includes(matchId);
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

/**
 * The hub tells about this result: joined here (or, backlog C15 З455, sat in its waiting room here), results never
 * shown here.
 */
export function isAwayResult(
  matchId: string,
  storage: Pick<Storage, 'getItem'> = deviceStorage(),
): boolean {
  const here =
    read(storage, JOINED_KEY).includes(matchId) || read(storage, WAITED_KEY).includes(matchId);
  return here && !read(storage, SEEN_KEY).includes(matchId);
}
