/**
 * Guest session (spec #69 §1, §4, §5): the first launch signs in anonymously and keeps the token; every room join
 * sends it. A token the server no longer knows (401 on join) is dropped and a new guest is made once.
 *
 * Retention audit r3 (spec §25 З330): where the page and the server share one address (the playtest site), the server's
 * session cookie lives in the browser beside the token. A browser that lost localStorage but kept the cookie (Safari
 * after 7 days away) is the same player: the sign-in takes that session back instead of a new guest, which the server
 * refuses for a signed-in cookie. The cookie never travels cross-site, so other setups are unchanged.
 */
import type { TokenStore } from './token-store.ts';

/** The token of Better Auth's anonymous sign-in answer: printable ASCII, bounded; anything else is a failure. */
export function tokenOf(body: unknown): string | null {
  const token = (body as { token?: unknown } | null)?.token;
  return typeof token === 'string' && /^[\x21-\x7e]{1,512}$/.test(token) ? token : null;
}

/** A refused sign-in or join, with the HTTP status as `code` like the Colyseus SDK's errors. */
export class AuthError extends Error {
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

/** The onboarding's sign-in (З330): whether this browser's cookie session is the player coming back. */
export interface AgeStepOptions extends SignInOptions {
  /**
   * `restore` (default): a session the cookie still holds, guest or account, is this player and comes back as it is
   * (its nick and the server's age record stay). `drop`: this device chose to start over (signed out, deleted the
   * account, or its session went elsewhere): the cookie's session is ended first, so it never returns.
   */
  readonly cookie?: 'restore' | 'drop';
  /** Called when the cookie's session came back, with the server's `minorUntil` (null: an adult by its record). */
  readonly onRestored?: (minorUntil: string | null) => void;
}

/** A session this browser's cookie still holds: its token, the player's nick and the server's minorUntil. */
interface CookieSession {
  readonly token: string;
  readonly nick: string | null;
  /** `YYYY-MM-01` while the player is 13–17 by the server's record, else null. */
  readonly minorUntil: string | null;
  /** A guest's session; false for an account with a login (Google, Apple, Discord, email). */
  readonly guest: boolean;
}

/** Better Auth's answer to an anonymous sign-in while the cookie holds a guest's session (З330). */
const SIGNED_IN_ALREADY = 'ANONYMOUS_USERS_CANNOT_SIGN_IN_AGAIN_ANONYMOUSLY';

/** The month of the server's `minorUntil` while it lies ahead, as the age step writes it. */
function minorUntilOf(user: unknown, now: Date): string | null {
  const raw = (user as { minorUntil?: unknown } | null)?.minorUntil;
  if (typeof raw !== 'string') return null;
  const at = new Date(raw);
  if (Number.isNaN(at.getTime()) || at.getTime() <= now.getTime()) return null;
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * The session of this browser's cookie (`GET /api/auth/get-session` without a token): null when there is none, it
 * expired or was revoked, or the server cannot be reached (the sign-in that follows then reports why). A server that
 * is busy (429, 5xx) says nothing about the session: it throws, so the step asks again. Read as «no session», an
 * account's cookie would be replaced by a new guest.
 */
async function cookieSession(
  endpoint: string,
  fetchFn: typeof fetch,
): Promise<CookieSession | null> {
  try {
    const res = await fetchFn(`${endpoint}/api/auth/get-session`, { method: 'GET' });
    if (res.status === 429 || res.status >= 500) throw new AuthError(res.status);
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as {
      session?: unknown;
      user?: unknown;
    } | null;
    const token = tokenOf(body?.session ?? null);
    if (token === null) return null;
    return {
      token,
      nick: nickOf(body),
      minorUntil: minorUntilOf(body?.user, new Date()),
      guest: (body?.user as { isAnonymous?: unknown } | null)?.isAnonymous !== false,
    };
  } catch (e) {
    if (e instanceof AuthError) throw e;
    return null;
  }
}

/** Ends the session of this browser's cookie, if any (`POST /api/auth/sign-out` without a token); errors are ignored. */
async function dropCookieSession(endpoint: string, fetchFn: typeof fetch): Promise<void> {
  try {
    await fetchFn(`${endpoint}/api/auth/sign-out`, { method: 'POST' });
  } catch {
    // Offline: the sign-in after it says so.
  }
}

/**
 * Where this device is (issue 109 decision 6, spec §25 З1060): the server counts the quiet hours of notices and the player's
 * week in it, and takes Kyiv's time when it is not told. Null when the browser does not say.
 */
function deviceTimeZone(): string | null {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

async function signIn(
  endpoint: string,
  store: TokenStore,
  fetchFn: typeof fetch,
  options: SignInOptions = {},
  /** false after the device chose to start over: a refusal never takes the cookie's session back. */
  restoreOnRefusal = true,
): Promise<{ token: string; nick: string | null; restored: CookieSession | null }> {
  const headers: Record<string, string> = {};
  if (options.locale !== undefined) headers['Accept-Language'] = options.locale;
  const init: RequestInit = { method: 'POST', headers };
  const timeZone = deviceTimeZone();
  if (options.minorUntil != null || timeZone !== null) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify({
      ...(options.minorUntil == null ? {} : { minorUntil: options.minorUntil }),
      ...(timeZone === null ? {} : { timeZone }),
    });
  }
  const res = await fetchFn(`${endpoint}/api/auth/sign-in/anonymous`, init);
  if (!res.ok) {
    // З330: the cookie holds a guest's session; that guest is this player, so its session is taken back.
    const refused =
      restoreOnRefusal && res.status === 400 ? await res.json().catch(() => null) : null;
    if ((refused as { code?: unknown } | null)?.code === SIGNED_IN_ALREADY) {
      const back = await cookieSession(endpoint, fetchFn);
      if (back !== null) {
        await store.set(back.token);
        return { token: back.token, nick: back.nick, restored: back };
      }
    }
    throw new AuthError(res.status);
  }
  const body: unknown = await res.json();
  const token = tokenOf(body);
  if (token === null) throw new AuthError(502);
  await store.set(token);
  return { token, nick: nickOf(body), restored: null };
}

/**
 * Onboarding (#94 decision 1): the first sign-in happens only after the age step passes. Returns the guest's
 * generated nick for the nick step; null when the server sent none or another tab already made the guest.
 */
export async function signInAfterAgeStep(
  endpoint: string,
  store: TokenStore,
  options: AgeStepOptions,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  // One guest per profile: a tab that onboarded first already made it (the second sign-in would replace it).
  if ((await store.get()) !== null || signingIn.has(store)) return null;
  const { cookie = 'restore', onRestored, ...signInOptions } = options;
  const running = ageStepSignIn(endpoint, store, fetchFn, signInOptions, cookie);
  const token = running.then((r) => r.token);
  // Only a join that waits on it reports a failure; this branch just keeps the rejection handled.
  token.catch(() => undefined);
  signingIn.set(store, token);
  try {
    const done = await running;
    if (done.restored !== null) onRestored?.(done.restored.minorUntil);
    return done.nick;
  } finally {
    signingIn.delete(store);
  }
}

/**
 * The age step's sign-in. A returning browser asks for its cookie's session first, so an account (Google, email) comes
 * back too: only a guest's cookie makes the server refuse a new guest, an account's would quietly be replaced by one.
 */
async function ageStepSignIn(
  endpoint: string,
  store: TokenStore,
  fetchFn: typeof fetch,
  options: SignInOptions,
  cookie: 'restore' | 'drop',
): Promise<{ token: string; nick: string | null; restored: CookieSession | null }> {
  if (cookie === 'drop') {
    await dropCookieSession(endpoint, fetchFn);
    return signIn(endpoint, store, fetchFn, options, false);
  }
  const found = await cookieSession(endpoint, fetchFn);
  if (found === null) {
    const made = await signIn(endpoint, store, fetchFn, options);
    if (made.restored === null || !younger(made.restored, options.minorUntil)) return made;
    // A refusal took a guest's cookie session back after all (another tab made it meanwhile).
    try {
      return { ...made, restored: await keepYounger(endpoint, fetchFn, made.restored, options) };
    } catch (e) {
      await store.clear();
      throw e;
    }
  }
  if (younger(found, options.minorUntil) && !found.guest) {
    // З370, D631: an account with a login is never changed by another person's answer. Its session ends in this
    // browser (the owner signs in again and loses nothing), and the player who answered starts as a new guest.
    await dropCookieSession(endpoint, fetchFn);
    return signIn(endpoint, store, fetchFn, options, false);
  }
  const back = younger(found, options.minorUntil)
    ? await keepYounger(endpoint, fetchFn, found, options)
    : found;
  await store.set(back.token);
  return { token: back.token, nick: back.nick, restored: back };
}

/** The age step answered 13–17 with a later month than the server's record of this session (none for an adult). */
function younger(back: CookieSession, minorUntil: string | null | undefined): boolean {
  return minorUntil != null && (back.minorUntil === null || back.minorUntil < minorUntil);
}

/**
 * Scenario audit r5 group 5 M-2 (З370, D630): the guest who came back by cookie answered 13–17 (a shared computer: a
 * teen after an adult). The answer is taken: the server keeps the later month (`POST /api/me/minor`), and an older
 * answer never lifts a stored 13–17 record. Throws the server's refusal before the session is kept, so the step asks
 * again.
 */
async function keepYounger(
  endpoint: string,
  fetchFn: typeof fetch,
  back: CookieSession,
  options: SignInOptions,
): Promise<CookieSession> {
  const res = await fetchFn(`${endpoint}/api/me/minor`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${back.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ minorUntil: options.minorUntil }),
  });
  if (!res.ok) throw new AuthError(res.status);
  return { ...back, minorUntil: options.minorUntil ?? back.minorUntil };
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
