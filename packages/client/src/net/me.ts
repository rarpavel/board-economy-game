/**
 * The player's policy flags (spec 121 decision 1, server `GET /api/me` → `{ policy }`): what differs for 13–17 (D191).
 * The client never learns an age or a date, only these flags.
 */
import type { TokenStore } from './token-store.ts';

export interface PlayerPolicy {
  /** Decision 6: nudge texts, the hub guest banner among them. */
  readonly nudges: boolean;
  /** issue 110: `off-locked` = the online status is off and its Settings row is absent. */
  readonly onlineLocked: boolean;
}

/** Null = no session or no answer; callers then keep the adult defaults the server would refuse anyway. */
export async function loadPolicy(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  fetchFn: typeof fetch = fetch,
): Promise<PlayerPolicy | null> {
  try {
    const token = await tokens.get();
    if (token === null) return null;
    const res = await fetchFn(`${endpoint}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const p = ((await res.json().catch(() => null)) as { policy?: Record<string, unknown> } | null)
      ?.policy;
    if (typeof p !== 'object' || p === null) return null;
    return { nudges: p['nudges'] !== false, onlineLocked: p['onlineStatus'] === 'off-locked' };
  } catch {
    return null;
  }
}

/** `GET|PUT /api/profile/show-online` → `{ show }` (issue 110 decision 6); null = no answer or refused. */
export async function showOnline(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  show?: boolean,
  fetchFn: typeof fetch = fetch,
): Promise<boolean | null> {
  try {
    const token = await tokens.get();
    if (token === null) return null;
    const res = await fetchFn(`${endpoint}/api/profile/show-online`, {
      method: show === undefined ? 'GET' : 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(show === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(show === undefined ? {} : { body: JSON.stringify({ show }) }),
    });
    if (!res.ok) return null;
    const v = ((await res.json().catch(() => null)) as { show?: unknown } | null)?.show;
    return typeof v === 'boolean' ? v : null;
  } catch {
    return null;
  }
}
