/**
 * Guest session (spec #69 §1, §4, §5): the first launch signs in anonymously and keeps the token; every room join
 * sends it. A token the server no longer knows (401 on join) is dropped and a new guest is made once.
 */
import type { TokenStore } from './token-store.ts';

/** The token of Better Auth's anonymous sign-in answer: printable ASCII, bounded; anything else is a failure. */
function tokenOf(body: unknown): string | null {
  const token = (body as { token?: unknown } | null)?.token;
  return typeof token === 'string' && /^[\x21-\x7e]{1,512}$/.test(token) ? token : null;
}

/** A refused sign-in or join, with the HTTP status as `code` like the Colyseus SDK's errors. */
class AuthError extends Error {
  readonly code: number;

  constructor(code: number) {
    super(`guest sign-in failed (${code})`);
    this.code = code;
  }
}

/** The saved guest token, or a new guest's. */
export async function guestToken(
  endpoint: string,
  store: TokenStore,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const saved = await store.get();
  if (saved !== null) return saved;
  // One sign-in at a time per store: two joins at once must not make two guests (the last would win the store).
  const running = signingIn.get(store);
  if (running !== undefined) return running;
  const signIn = signInGuest(endpoint, store, fetchFn).finally(() => signingIn.delete(store));
  signingIn.set(store, signIn);
  return signIn;
}

const signingIn = new WeakMap<TokenStore, Promise<string>>();

async function signInGuest(
  endpoint: string,
  store: TokenStore,
  fetchFn: typeof fetch,
): Promise<string> {
  const res = await fetchFn(`${endpoint}/api/auth/sign-in/anonymous`, { method: 'POST' });
  if (!res.ok) throw new AuthError(res.status);
  const token = tokenOf(await res.json());
  if (token === null) throw new AuthError(502);
  await store.set(token);
  return token;
}

/**
 * Runs a join with the guest token; when the server does not know the token (401: expired, or a server that keeps
 * guests in memory restarted), it signs in again once and retries.
 */
export async function withGuest<T>(
  endpoint: string,
  store: TokenStore,
  join: (token: string) => Promise<T>,
  fetchFn: typeof fetch = fetch,
): Promise<T> {
  const token = await guestToken(endpoint, store, fetchFn);
  try {
    return await join(token);
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code !== 401) throw e;
    await store.clear();
    return join(await guestToken(endpoint, store, fetchFn));
  }
}
