/**
 * Google, Apple and Discord in the browser (#109 decisions 2 and 7, UX v2 §4.3 «Прив'язка входу»). The web client is
 * on another origin of the same site (or on this one, З331) and keeps its session in a bearer token, so Better Auth's
 * OAuth cookies (the state cookie, the new session) live only on this server's own site. Four steps carry the flow
 * across:
 * - `POST /api/account/social/start` (bearer) `{ provider, intent: 'link' | 'signIn', popup }` → `{ ticket }`: one use,
 *   2 minutes. `link` adds the provider to the signed-in player (a guest becomes the account, same id); `signIn`
 *   reaches the provider's existing account and, from a guest, merges the guest into it (D165). 401 no session, 403
 *   `deleting`, 404 provider not offered, 409 `inMatch` (a guest in a room is not merged, the same rule as email).
 *   `signIn` also starts with no session at all (З1030: a fresh device, before the age step makes its guest): it can
 *   only reach an account that exists, since sign-up is off, so nobody gets in or is created without an age answer.
 * - `POST /api/account/social/go` (a form the client submits as a top-level navigation, `ticket=`): only from a
 *   trusted origin (the browser sets `Origin`; another site cannot start a flow in the player's browser, so a login
 *   is never linked to somebody else's guest). Starts Better Auth's flow and sends the browser to the provider with
 *   the state cookie set on this site.
 * - `GET /api/account/social/done?h=` is where Better Auth sends the browser back, on success and on error. For
 *   `signIn` it reads the new session from its cookie, merges the guest, forgets the cookie and hands the token over
 *   through a one-use code. It ends on `{origin}/auth-return.html#social=<result>[&code=][&popup=1]`.
 * - `POST /api/account/social/claim` `{ code }` → `{ token }` (one use, 10 minutes; 404 otherwise).
 * One flow lives in one browser (З1130): `go` leaves it a cookie, and `done` and a browser's `claim` go on only with it.
 * Results: `linked`, `signedIn` (with `code`), `exists` (the login has another account: «Цей вхід уже має акаунт…»,
 * then `signIn`), `otherAccount` (the same for an account, which is never merged; also an account's `signIn` that
 * reaches another account: an account re-confirms itself, e.g. before «Видалити акаунт», and never switches here), `noAccount` (sign-up is off),
 * `inMatch`, `cancelled`, `failed`.
 */
import { randomInt } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { parseCookies } from 'better-auth/cookies';
import { AUTH_BASE_PATH, trustedOrigins, type GameAuth } from '../auth/auth.ts';
import type { LoginProvider } from '../auth/logins.ts';
import { keepSessionCookie } from '../auth/session-cookie.ts';
import type { Db } from '../db/client.ts';
import { readBody, send } from '../profile.ts';
import { metrics } from '../metrics.ts';
import { CLIENT_IP_HEADER, isLoopback, type RateLimitStore } from '../rate-limit.ts';
import { isDeleting } from './deleting.ts';
import type { OnLinked } from './linked.ts';
import { mergeGuestInto } from './merge.ts';

export const SOCIAL_START_PATH = '/api/account/social/start';
export const SOCIAL_GO_PATH = '/api/account/social/go';
export const SOCIAL_DONE_PATH = '/api/account/social/done';
export const SOCIAL_CLAIM_PATH = '/api/account/social/claim';
/** The client's static page that hands the result to the app (popup) or back into it (same window). */
export const AUTH_RETURN_PAGE = '/auth-return.html';

/** Ticket, hand-off and claim code all live this long (the provider's own pages included). */
export const SOCIAL_TTL_MS = 10 * 60_000;
const TICKET_TTL_MS = 2 * 60_000;
/** З1030: provider sign-ins started without a session, per IP (a shared Wi‑Fi fits; each one is a row in the store). */
export const SESSIONLESS_START_LIMIT = { windowMs: 10 * 60_000, max: 30 } as const;

export type SocialResult =
  | 'linked'
  | 'signedIn'
  | 'exists'
  | 'otherAccount'
  | 'noAccount'
  | 'inMatch'
  | 'cancelled'
  | 'failed';

export interface SocialDeps {
  readonly auth: GameAuth;
  readonly db: Db | null;
  /** WEB_ORIGIN (null outside production: the local pages, auth.ts `trustedOrigins`). */
  readonly webOrigin: string | null;
  /** BETTER_AUTH_URL; null = this server's address from the request, as Better Auth's own handler takes it. */
  readonly baseURL: string | null;
  /** Providers with keys (logins.ts). */
  readonly providers: readonly LoginProvider[];
  /** The user holds a seat in a room of this process: a guest there is not merged (409 `inMatch`). */
  readonly holdsSeat: (userId: string) => boolean;
  /** Network audit r7 M2 (spec §25 З393): the same on the other slot during a rollout. */
  readonly seatElsewhere?: ((authorization: string) => Promise<boolean>) | null;
  readonly now?: () => number;
  /** #70: shared counters for the starts without a session; null = no limit (unit tests). */
  readonly limits?: RateLimitStore | null;
  /** #109 decision 8: `account_linked` for a guest merged here (a new link is reported by auth.ts). */
  readonly onLinked?: OnLinked;
}

type GameAuthCookie = Awaited<GameAuth['$context']>['authCookies']['sessionToken'];

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SECRET_LENGTH = 32;
/** 32 of 62 characters (≈190 bits) from the CSPRNG. */
export function socialSecret(): string {
  let s = '';
  for (let i = 0; i < SECRET_LENGTH; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}
export const Secret = z.string().regex(new RegExp(`^[${ALPHABET}]{${SECRET_LENGTH}}$`));

const TICKET = (id: string): string => `social-ticket:${id}`;
const HANDOFF = (id: string): string => `social-handoff:${id}`;
const CLAIM = (id: string): string => `social-claim:${id}`;

const Provider = z.enum(['google', 'apple', 'discord']);
const StartBody = z.strictObject({
  provider: Provider,
  intent: z.enum(['link', 'signIn']),
  popup: z.boolean(),
});
const Ticket = z.object({
  /** Both null for a sign-in started without a session (З1030). */
  userId: z.string().nullable(),
  token: z.string().nullable(),
  guest: z.boolean(),
  provider: Provider,
  intent: z.enum(['link', 'signIn']),
  popup: z.boolean(),
});
const Handoff = z.object({
  userId: z.string().nullable(),
  guest: z.boolean(),
  intent: z.enum(['link', 'signIn']),
  popup: z.boolean(),
  origin: z.string(),
  /** Absent in a hand-off written by a server from before З491 (10 minutes at most). */
  provider: Provider.optional(),
  /** З1130: the flow cookie of the browser that began it. Absent in one from an older server: such a flow is refused. */
  browser: z.string().optional(),
});
const Claim = z.object({ token: z.string(), browser: z.string().optional() });

export function bearer(req: IncomingMessage): Headers {
  const headers = new Headers();
  if (req.headers.authorization !== undefined)
    headers.set('authorization', req.headers.authorization);
  return headers;
}

/**
 * З1030: a request with no `Authorization` at all, from a device that has no session yet. A token the server does not
 * know is not one: that stays 401.
 */
export function sessionless(req: IncomingMessage): boolean {
  return req.headers.authorization === undefined;
}

/** Counts a start without a session; false = too many from this address. A store that fails lets it through. */
export async function sessionlessStartAllowed(
  deps: SocialDeps,
  req: IncomingMessage,
): Promise<boolean> {
  const ip = (req.headers[CLIENT_IP_HEADER] as string | undefined) ?? 'unknown';
  if (deps.limits == null || isLoopback(ip)) return true;
  try {
    const { windowMs, max } = SESSIONLESS_START_LIMIT;
    const r = await deps.limits.hit(`social-start:${ip}`, windowMs, max, (deps.now ?? Date.now)());
    if (!r.allowed) metrics.rateLimited.inc('socialStart');
    return r.allowed;
  } catch (e) {
    console.error('rate limit store failed', (e as Error).message);
    return true;
  }
}

/** The trusted browser origin of the request (`Origin`), or null. `*` in a pattern stands for a port. */
export function trustedOriginOf(
  origin: string | undefined,
  webOrigin: string | null,
): string | null {
  if (origin === undefined || origin === 'null') return null;
  for (const pattern of trustedOrigins(webOrigin)) {
    if (pattern === origin) return origin;
    if (pattern.endsWith(':*') && /^:\d{1,5}$/.test(origin.slice(pattern.length - 2))) {
      if (origin.startsWith(pattern.slice(0, -1))) return origin;
    }
  }
  return null;
}

/** This server's public address, the way Better Auth's node handler builds it (better-call `toNodeHandler`). */
export function baseOf(req: IncomingMessage, baseURL: string | null): string {
  if (baseURL !== null) return new URL(baseURL).origin;
  const proto =
    String(req.headers['x-forwarded-proto'] ?? 'http')
      .split(',')[0]
      ?.trim() ?? 'http';
  return `${proto}://${req.headers.host ?? 'localhost'}`;
}

export function redirect(
  res: ServerResponse,
  location: string,
  cookies: readonly string[] = [],
): void {
  res.writeHead(303, {
    location,
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    ...(cookies.length === 0 ? {} : { 'set-cookie': [...cookies] }),
  });
  res.end();
}

/** `{origin}/auth-return.html#social=…`: a fragment, so the code reaches no server log and no Referer. */
export function returnURL(
  origin: string,
  result: SocialResult,
  popup: boolean,
  code: string | null = null,
): string {
  const p = new URLSearchParams({ social: result });
  if (code !== null) p.set('code', code);
  if (popup) p.set('popup', '1');
  return `${origin}${AUTH_RETURN_PAGE}#${p.toString()}`;
}

/** Better Auth's `?error=` of the callback, as the client's result. */
export function resultOfError(
  error: string,
  intent: 'link' | 'signIn',
  guest: boolean,
): SocialResult {
  if (error === 'access_denied' || error === 'user_cancelled_authorize') return 'cancelled';
  if (intent === 'link' && error === 'account_already_linked_to_different_user') {
    return guest ? 'exists' : 'otherAccount';
  }
  if (intent === 'signIn' && (error === 'signup_disabled' || error === 'account_not_linked')) {
    return 'noAccount';
  }
  return 'failed';
}

export async function put(
  auth: GameAuth,
  identifier: string,
  value: unknown,
  ttlMs: number,
  now: number,
): Promise<void> {
  const ctx = await auth.$context;
  await ctx.internalAdapter.createVerificationValue({
    identifier,
    value: JSON.stringify(value),
    expiresAt: new Date(now + ttlMs),
  });
}

export async function take<T>(
  auth: GameAuth,
  identifier: string,
  schema: z.ZodType<T>,
  now: number,
): Promise<T | null> {
  const ctx = await auth.$context;
  const v = await ctx.internalAdapter.consumeVerificationValue(identifier);
  if (v === null || v.expiresAt.getTime() <= now) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(v.value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** З1130: the cookie that keeps a flow in the browser that began it, with the attributes of Better Auth's own. */
async function flowCookie(auth: GameAuth): Promise<{ name: string; line: (v: string) => string }> {
  const ctx = await auth.$context;
  // From `go` to the claim: the hand-off and the claim code can each take their whole time.
  const c = ctx.createAuthCookie('social_flow', { maxAge: (2 * SOCIAL_TTL_MS) / 1000 });
  return {
    name: c.name,
    line: (value) =>
      cookieLine(c.name, value, value === '' ? 0 : (c.attributes.maxAge ?? 0), c.attributes),
  };
}

/** The flow cookie of the request; null = none. */
async function flowOf(auth: GameAuth, req: IncomingMessage): Promise<string | null> {
  const value = parseCookies(req.headers.cookie ?? '').get((await flowCookie(auth)).name);
  return value === undefined || value === '' ? null : value;
}

export async function handleSocialStart(
  deps: SocialDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const fresh = sessionless(req);
    const session = fresh ? null : await deps.auth.api.getSession({ headers: bearer(req) });
    if (session === null && !fresh) return send(res, 401);
    if (session !== null && isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    const raw = await readBody(req, 256);
    let body: z.infer<typeof StartBody> | null = null;
    try {
      const parsed = raw === null ? null : StartBody.safeParse(JSON.parse(raw));
      body = parsed?.success === true ? parsed.data : null;
    } catch {
      body = null;
    }
    if (body === null) return send(res, 400, { error: 'invalid' });
    // Linking needs the player the login is linked to.
    if (session === null && body.intent !== 'signIn') return send(res, 401);
    if (!deps.providers.includes(body.provider)) return send(res, 404);
    if (session === null && !(await sessionlessStartAllowed(deps, req))) return send(res, 429);
    const guest = session?.user.isAnonymous === true;
    if (body.intent === 'signIn' && guest && deps.holdsSeat(session.user.id)) {
      return send(res, 409, { error: 'inMatch' });
    }
    const authorization = req.headers.authorization;
    if (
      body.intent === 'signIn' &&
      guest &&
      deps.seatElsewhere != null &&
      authorization !== undefined &&
      (await deps.seatElsewhere(authorization))
    ) {
      return send(res, 409, { error: 'inMatch' });
    }
    const ticket = socialSecret();
    await put(
      deps.auth,
      TICKET(ticket),
      {
        userId: session?.user.id ?? null,
        token: session?.session.token ?? null,
        guest,
        provider: body.provider,
        intent: body.intent,
        popup: body.popup,
      },
      TICKET_TTL_MS,
      (deps.now ?? Date.now)(),
    );
    return send(res, 200, { ticket });
  } catch (e) {
    console.error('social start failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}

export async function handleSocialGo(
  deps: SocialDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const origin = trustedOriginOf(req.headers.origin, deps.webOrigin);
    // Only the game's own page starts a flow: a form on another site would link a login to the sender's guest.
    if (origin === null) return send(res, 403);
    const now = (deps.now ?? Date.now)();
    const raw = (await readBody(req, 256)) ?? '';
    const id = Secret.safeParse(new URLSearchParams(raw).get('ticket') ?? '');
    const t = id.success ? await take(deps.auth, TICKET(id.data), Ticket, now) : null;
    if (t === null) return redirect(res, returnURL(origin, 'failed', false));
    const ctx = await deps.auth.$context;
    if (t.token === null) {
      if (t.intent !== 'signIn') return redirect(res, returnURL(origin, 'failed', t.popup));
    } else {
      const live = await ctx.internalAdapter.findSession(t.token);
      if (
        live === null ||
        live.session.userId !== t.userId ||
        live.session.expiresAt.getTime() <= now
      ) {
        return redirect(res, returnURL(origin, 'failed', t.popup));
      }
    }
    // З1030: a device that says it has no session may still hold a guest's cookie here (page and server on one address,
    // З331). Better Auth merges that guest at the callback, so `done` must know it: one at a table answers `inMatch`.
    const kept =
      t.token === null && req.headers.cookie !== undefined
        ? await deps.auth.api.getSession({ headers: new Headers({ cookie: req.headers.cookie }) })
        : null;
    const cookieGuest = kept?.user.isAnonymous === true ? kept.user.id : null;
    const base = baseOf(req, deps.baseURL);
    const handoff = socialSecret();
    const browser = socialSecret();
    await put(
      deps.auth,
      HANDOFF(handoff),
      {
        userId: t.userId ?? cookieGuest,
        guest: t.guest || cookieGuest !== null,
        intent: t.intent,
        popup: t.popup,
        origin,
        provider: t.provider,
        browser,
      },
      SOCIAL_TTL_MS,
      now,
    );
    const back = `${base}${SOCIAL_DONE_PATH}?h=${handoff}`;
    const headers = new Headers({ 'content-type': 'application/json', origin });
    const ip = req.headers[CLIENT_IP_HEADER];
    if (typeof ip === 'string') headers.set(CLIENT_IP_HEADER, ip);
    // `link` runs on the player's session; `signIn` on none, so Better Auth signs in to the provider's account and
    // `done` merges the guest (the anonymous plugin cannot: the callback carries no guest session).
    if (t.intent === 'link') headers.set('authorization', `Bearer ${t.token}`);
    const r = await deps.auth.handler(
      new Request(
        `${base}${AUTH_BASE_PATH}/${t.intent === 'link' ? 'link-social' : 'sign-in/social'}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            provider: t.provider,
            callbackURL: back,
            errorCallbackURL: back,
            disableRedirect: true,
          }),
        },
      ),
    );
    const out = (await r.json().catch(() => null)) as { url?: unknown } | null;
    if (!r.ok || typeof out?.url !== 'string' || !out.url.startsWith('https://')) {
      console.error('social go refused', r.status);
      return redirect(res, returnURL(origin, 'failed', t.popup));
    }
    return redirect(res, out.url, [
      ...r.headers.getSetCookie(),
      (await flowCookie(deps.auth)).line(browser),
    ]);
  } catch (e) {
    console.error('social go failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}

/** Expires the cookie of the session Better Auth set on this site: the client keeps the token, not the cookie. */
async function forgetCookie(auth: GameAuth): Promise<string> {
  const ctx = await auth.$context;
  const c = ctx.authCookies.sessionToken;
  return cookieLine(c.name, '', 0, c.attributes);
}

function cookieLine(
  name: string,
  value: string,
  maxAge: number,
  a: GameAuthCookie['attributes'],
): string {
  return [
    `${name}=${value}`,
    `Max-Age=${maxAge}`,
    `Path=${a.path ?? '/'}`,
    ...(a.secure === true ? ['Secure'] : []),
    ...(a.httpOnly === true ? ['HttpOnly'] : []),
    ...(typeof a.sameSite === 'string' ? [`SameSite=${a.sameSite}`] : []),
  ].join('; ');
}

/**
 * Who may keep the new session `signedIn` of a provider's sign-in, started by `starter`: an account only itself; a
 * guest is merged into the account first (D165). A refusal ends the new session. No starter (`userId` null, З1030): the
 * device had no session, so there is nobody to merge or to mix up.
 */
export async function settleSignIn(
  deps: SocialDeps,
  starter: {
    readonly userId: string | null;
    readonly guest: boolean;
    readonly provider?: LoginProvider | undefined;
  },
  signedIn: {
    readonly user: { readonly id: string };
    readonly session: { readonly token: string };
  },
): Promise<'signedIn' | 'otherAccount' | 'inMatch'> {
  if (starter.userId === null || signedIn.user.id === starter.userId) return 'signedIn';
  const ctx = await deps.auth.$context;
  if (!starter.guest) {
    // An account signs in only as itself (a fresh session for «Видалити акаунт»): another account's login would
    // hand this device that account (and its deletion). Switching accounts goes through «Вийти».
    await ctx.internalAdapter.deleteSession(signedIn.session.token);
    return 'otherAccount';
  }
  if (deps.db === null) return 'signedIn';
  if (deps.holdsSeat(starter.userId)) {
    await ctx.internalAdapter.deleteSession(signedIn.session.token);
    return 'inMatch';
  }
  // D165: the account absorbs the guest. An account waiting for its deletion takes no guest: the sign-in still
  // goes through and the client offers «Скасувати видалення» (the same as the email code).
  const merged = await mergeGuestInto(deps.db, starter.userId, signedIn.user.id);
  if (merged !== 'merged' && merged !== 'deleting' && merged !== 'missing') {
    console.warn('guest merge refused', merged);
  }
  if (merged === 'merged' && starter.provider !== undefined)
    deps.onLinked?.(signedIn.user.id, { method: starter.provider, merged_guest: true });
  return 'signedIn';
}

export async function handleSocialDone(
  deps: SocialDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'GET') return send(res, 405);
    const now = (deps.now ?? Date.now)();
    const url = new URL(req.url ?? '/', 'http://x');
    const id = Secret.safeParse(url.searchParams.get('h') ?? '');
    const h = id.success ? await take(deps.auth, HANDOFF(id.data), Handoff, now) : null;
    // Without the hand-off there is no trusted origin to go back to.
    if (h === null) return send(res, 404);
    // З1130: the address of another browser's flow ends here, before anything is read or changed.
    if (h.browser === undefined || h.browser !== (await flowOf(deps.auth, req)))
      return redirect(res, returnURL(h.origin, 'failed', h.popup));
    const error = url.searchParams.get('error');
    const back = (result: SocialResult, cookies: string[] = [], code: string | null = null): void =>
      redirect(res, returnURL(h.origin, result, h.popup, code), cookies);
    if (error !== null) return back(resultOfError(error, h.intent, h.guest));
    if (h.intent === 'link') return back('linked');

    const cookies = [await forgetCookie(deps.auth)];
    const cookie = req.headers.cookie;
    const session =
      cookie === undefined
        ? null
        : await deps.auth.api.getSession({ headers: new Headers({ cookie }) });
    if (session === null) return back('failed', cookies);
    const result = await settleSignIn(deps, h, session);
    if (result !== 'signedIn') return back(result, cookies);
    const code = socialSecret();
    await put(
      deps.auth,
      CLAIM(code),
      { token: session.session.token, browser: h.browser },
      SOCIAL_TTL_MS,
      now,
    );
    return back('signedIn', cookies, code);
  } catch (e) {
    console.error('social done failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}

/** Every browser names itself `Mozilla/…`; `Sec-Fetch-Site` comes from those of 2023 and later. */
function fromBrowser(req: IncomingMessage): boolean {
  return (
    req.headers['sec-fetch-site'] !== undefined ||
    /^Mozilla\//i.test(req.headers['user-agent'] ?? '')
  );
}

export async function handleSocialClaim(
  deps: SocialDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const raw = await readBody(req, 256);
    let code: string | null = null;
    try {
      const parsed = z.strictObject({ code: Secret }).safeParse(JSON.parse(raw ?? ''));
      code = parsed.success ? parsed.data.code : null;
    } catch {
      code = null;
    }
    if (code === null) return send(res, 400);
    const c = await take(deps.auth, CLAIM(code), Claim, (deps.now ?? Date.now)());
    if (c === null) return send(res, 404);
    // З1130: a browser's claim needs the cookie of its flow.
    const flow = await flowOf(deps.auth, req);
    if ((flow !== null || fromBrowser(req)) && (c.browser === undefined || c.browser !== flow))
      return send(res, 404);
    // З331: `done` forgets the cookie Better Auth set during the provider's redirects, before the device has taken the
    // session (it may never claim it, or the session is ended there); the page that claims the token keeps it (З330).
    await keepSessionCookie(deps.auth, req, res, c.token);
    res.appendHeader('set-cookie', (await flowCookie(deps.auth)).line(''));
    return send(res, 200, { token: c.token });
  } catch (e) {
    console.error('social claim failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
