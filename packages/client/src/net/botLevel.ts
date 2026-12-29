/**
 * The bot level of the player's solo matches (#97, spec 97 decisions 4, 5; server `profile.ts`):
 * `GET /api/profile/bot-level` → `{ level, lock, effective }`; `PUT` `{ lock: level | null }` locks a level in Settings
 * or returns to «Авто за результатом». The ladder (`level`) moves on the server only; the client never sets it.
 */
import { deviceStorage } from '../app/storage.ts';
import type { TokenStore } from './token-store.ts';

/** The server's levels in ladder order (`@rollisle/bots` BOT_LEVELS; the client does not import bots). */
export const BOT_LEVELS = ['easy', 'intermediate', 'medium', 'expert'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export interface BotLevelView {
  readonly level: BotLevel;
  readonly lock: BotLevel | null;
  /** What the bots of the next solo match get: the lock, else the earned level. */
  readonly effective: BotLevel;
}

/** Spec §25 З980: the level last heard from the server, for a match on the device without it. */
const LAST_LEVEL_KEY = 'rl.botLevel';

const isLevel = (v: unknown): v is BotLevel => BOT_LEVELS.some((l) => l === v);

export function lastBotLevel(storage: Pick<Storage, 'getItem'> = deviceStorage()): BotLevel {
  const v = storage.getItem(LAST_LEVEL_KEY);
  return isLevel(v) ? v : 'easy';
}

export function parseBotLevel(body: unknown): BotLevelView | null {
  const known = (body ?? {}) as Record<string, unknown>;
  // Spec §25 З900: with the expert level the server puts the real values in `full`, `medium` in the older fields.
  const b = (known['full'] ?? known) as Record<string, unknown>;
  const { level, lock, effective } = b;
  if (!isLevel(level) || !isLevel(effective) || !(lock === null || isLevel(lock))) return null;
  return { level, lock, effective };
}

async function call(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  fetchFn: typeof fetch,
  lock?: BotLevel | null,
): Promise<BotLevelView | null> {
  try {
    const token = await tokens.get();
    if (token === null) return null;
    const res = await fetchFn(`${endpoint}/api/profile/bot-level`, {
      method: lock === undefined ? 'GET' : 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(lock === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(lock === undefined ? {} : { body: JSON.stringify({ lock }) }),
    });
    if (!res.ok) return null;
    const view = parseBotLevel(await res.json().catch(() => null));
    if (view !== null) deviceStorage().setItem(LAST_LEVEL_KEY, view.effective);
    return view;
  } catch {
    return null;
  }
}

/** Null = no session, no connection or no database behind the server. */
export function loadBotLevel(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  fetchFn: typeof fetch = fetch,
): Promise<BotLevelView | null> {
  return call(endpoint, tokens, fetchFn);
}

/** `null` = «Авто за результатом». Null answer = not saved. */
export function setBotLevelLock(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  lock: BotLevel | null,
  fetchFn: typeof fetch = fetch,
): Promise<BotLevelView | null> {
  return call(endpoint, tokens, fetchFn, lock);
}
