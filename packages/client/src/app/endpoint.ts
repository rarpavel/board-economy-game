/** The game server of this build and the guest token store of this browser profile (#46, #69). */
import { serverEndpoint } from '../net/connection.ts';
import { WebTokenStore } from '../net/token-store.ts';

export const ENDPOINT = serverEndpoint(
  import.meta.env['VITE_SERVER_URL'] as string | undefined,
  location,
);
/** The guest of this browser profile (#69, D87): one token in localStorage, shared by the tabs. */
export const TOKENS = new WebTokenStore(localStorage);
