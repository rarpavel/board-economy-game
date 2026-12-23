/** The game server of this build and the guest token store of this browser profile (#46, #69). */
import { serverEndpoint } from '../net/connection.ts';
import { guestToken } from '../net/guest.ts';
import { WebTokenStore } from '../net/token-store.ts';
import { deviceStorage } from './storage.ts';

export const ENDPOINT = serverEndpoint(
  import.meta.env['VITE_SERVER_URL'] as string | undefined,
  location,
);
/** The guest of this browser profile (#69, D87): one token in localStorage, shared by the tabs. */
export const TOKENS = new WebTokenStore(deviceStorage());

/**
 * The token for a hub screen (Друзі, Ліга, Скіни, Профіль): the saved one, or a new guest's when this profile has none
 * yet (round 2 re-audit u2 M6: the screens said «Немає зв'язку» until the first room made the guest). Null when the
 * server cannot be reached; the screen then says so.
 */
export function hubToken(fetchFn: typeof fetch = fetch): Promise<string | null> {
  return guestToken(ENDPOINT, TOKENS, fetchFn).catch(() => null);
}
