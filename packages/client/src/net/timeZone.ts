/**
 * Where this device is (issue 109 decision 6, D184): the server counts the quiet hours of notices and the player's week
 * in it, and takes Kyiv's time when it is not told. A new guest sends it with the sign-in (spec §25 З1060); a player who
 * already exists tells it on opening the game (З1062, `PUT /api/profile/time-zone` `{ timeZone }`). The server decides:
 * the same zone changes nothing, another one counts from the next Monday, at most once per 30 days (429).
 */
import type { TokenStore } from './token-store.ts';

/** Null when the browser does not say. */
export function deviceTimeZone(): string | null {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** Tells the zone now and, when it changed or did not get through, once the page shows again; returns the stop. */
export function watchTimeZone(
  endpoint: string,
  tokens: Pick<TokenStore, 'get'>,
  fetchFn: typeof fetch = fetch,
): () => void {
  /** The player and the zone the server has answered about. */
  let told: string | null = null;
  let asking = false;
  const tell = async (): Promise<void> => {
    const zone = deviceTimeZone();
    if (asking || zone === null) return;
    asking = true;
    try {
      const token = await tokens.get();
      const what = `${token} ${zone}`;
      if (token === null || what === told) return;
      const res = await fetchFn(`${endpoint}/api/profile/time-zone`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ timeZone: zone }),
      });
      if (res.status !== 401 && res.status < 500) told = what;
    } catch {
      // No connection: the next time the page shows.
    } finally {
      asking = false;
    }
  };
  const onShow = (): void => {
    if (document.visibilityState === 'visible') void tell();
  };
  void tell();
  document.addEventListener('visibilitychange', onShow);
  return () => document.removeEventListener('visibilitychange', onShow);
}
