/**
 * Guest session (spec #69 §1, §4, §5): the first launch signs in anonymously and keeps the token; every room join
 * sends it. A token the server no longer knows (401 on join) is dropped and a new guest is made once.
 */
import type { TokenStore } from './token-store.ts';

/** The token of Better Auth's anonymous sign-in answer: printable ASCII, bounded; anything else is a failure. */
export function tokenOf(body: unknown): string | null {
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
  return (await signIn(endpoint, store, fetchFn)).token;
}

/** The generated nick of the sign-in answer (D31), when it is a plain bounded string. */
function nickOf(body: unknown): string | null {
  const nick = (body as { user?: { nick?: unknown } } | null)?.user?.nick;
  return typeof nick === 'string' && nick.length > 0 && nick.length <= 64 ? nick : null;
}

/** What the onboarding sign-in sends (#94): the nick language, and for 13–17 the month the player turns 18. */
export interface SignInOptions {
  readonly locale?: string;
  /** `YYYY-MM-01`; absent for adults (decision 3). */
  readonly minorUntil?: string | null;
}

async function signIn(
  endpoint: string,
  store: TokenStore,
  fetchFn: typeof fetch,
  options: SignInOptions = {},
): Promise<{ token: string; nick: string | null }> {
  const headers: Record<string, string> = {};
  if (options.locale !== undefined) headers['Accept-Language'] = options.locale;
  const init: RequestInit = { method: 'POST', headers };
  if (options.minorUntil != null) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify({ minorUntil: options.minorUntil });
  }
  const res = await fetchFn(`${endpoint}/api/auth/sign-in/anonymous`, init);
  if (!res.ok) throw new AuthError(res.status);
  const body: unknown = await res.json();
  const token = tokenOf(body);
  if (token === null) throw new AuthError(502);
  await store.set(token);
  return { token, nick: nickOf(body) };
}

/**
 * Onboarding (#94 decision 1): the first sign-in happens only after the age step passes. Returns the guest's
 * generated nick for the nick step; null when the server sent none or another tab already made the guest.
 */
export async function signInAfterAgeStep(
  endpoint: string,
  store: TokenStore,
  options: SignInOptions,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  // One guest per profile: a tab that onboarded first already made it (the second sign-in would replace it).
  if ((await store.get()) !== null || signingIn.has(store)) return null;
  const running = signIn(endpoint, store, fetchFn, options);
  const token = running.then((r) => r.token);
  // Only a join that waits on it reports a failure; this branch just keeps the rejection handled.
  token.catch(() => undefined);
  signingIn.set(store, token);
  try {
    return (await running).nick;
  } finally {
    signingIn.delete(store);
  }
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
    // Scenario audit r2 group 6 H-1: a session deleted or moved elsewhere starts this device over, no quiet guest.
    if (goneHandler !== null && (await goneHandler())) throw e;
    await store.clear();
    return join(await guestToken(endpoint, store, fetchFn));
  }
}

let goneHandler: (() => Promise<boolean>) | null = null;

/**
 * The app's answer to a join refused with 401 (app/sessionCheck.ts): true when it took over (the device starts over),
 * false to make a new guest as before. Returns the unregister function.
 */
export function onSessionGone(handler: () => Promise<boolean>): () => void {
  goneHandler = handler;
  return () => {
    if (goneHandler === handler) goneHandler = null;
  };
}
