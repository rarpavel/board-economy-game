/**
 * Guest identity (spec #69; spec v9 §12 «Акаунт» D31, «Кімната» D86, D87; §16 «Акаунти й клієнти» D88, D90; ADR
 * 0001). Better Auth runs in the game server's process with only the `anonymous` plugin (a guest at once) and the
 * `bearer` plugin (the web client is cross-site and the apps have no cookies, so the session token travels in the
 * Authorization header). #109 part 2 adds the logins a guest links (Google, Apple, Discord, a 6-digit email code;
 * no passwords, no magic links) with linking only from a signed-in session: same-email sign-in never links (D88).
 */
import { createHmac } from 'node:crypto';
import { metrics } from '../metrics.ts';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { anonymous, bearer, emailOTP } from 'better-auth/plugins';
import { CLIENT_IP_HEADER, isLoopback, LIMITS, type RateLimitStore } from '../rate-limit.ts';
import type { BotLevel } from '@rollisle/bots';
import type { Db } from '../db/client.ts';
import { botLevelView } from '../profile.ts';
import { accounts, sessions, users, verifications } from '../db/auth-schema.ts';
import { generateNick, nickLocale } from './nick.ts';
import { previousSecret } from './previous-secret.ts';
import { sameHost } from './session-cookie.ts';
import { LinkMethod, mergeMethodOf, type OnLinked } from '../accounts/linked.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import type { EmailSender, SocialLogins } from './logins.ts';
import { isMinor } from '../accounts/minor.ts';
import { isDeleting } from '../accounts/deleting.ts';
import { DEFAULT_TIME_ZONE, validTimeZone } from '../accounts/time-zone.ts';

/** Where Better Auth's routes live on the game server's HTTP port. */
export const AUTH_BASE_PATH = '/api/auth';

/** D88: guests created per IP per hour (the daily cap and shared counters come with #70). */
export const GUEST_SIGNUPS_PER_HOUR = 5;

/**
 * A guest has no other way back than this device's token (D87), so the session lives long and renews itself each
 * day it is used.
 */
const SESSION_EXPIRES_SEC = 180 * 24 * 60 * 60;
const SESSION_UPDATE_AGE_SEC = 24 * 60 * 60;

/**
 * The only routes a client may call. Better Auth turns on more by default (update-user would let a guest set an
 * unfiltered display name, delete-anonymous-user would leave its seats pointing at nobody); nick editing is #94,
 * deleting an account and linking are #109.
 */
export const OPEN_AUTH_PATHS: ReadonlySet<string> = new Set([
  '/sign-in/anonymous',
  '/get-session',
  '/sign-out',
  '/ok',
  // #109: link a provider to the signed-in guest; sign in to an existing account (the merge path); the OAuth return;
  // the profile's list of linked logins.
  '/link-social',
  '/sign-in/social',
  '/callback/:id',
  '/list-accounts',
]);

/**
 * #109: the email-code routes a client may call when a sender is configured: a sign-in code to an existing
 * account's address, and signing in with it. Linking an address to a guest goes through `/api/account/link-email`
 * (accounts/link-email.ts), which calls Better Auth's change-email routes from the server.
 */
export const EMAIL_AUTH_PATHS: ReadonlySet<string> = new Set([
  '/email-otp/send-verification-otp',
  '/sign-in/email-otp',
]);

/** #109 decision 1: the email code (D131: a code, not a link; links break in messenger webviews). */
export const OTP_LENGTH = 6;
export const OTP_EXPIRES_SEC = 10 * 60;
export const OTP_ATTEMPTS = 5;
/** #109 acceptance, #70 store: email codes sent per address and per client IP. */
export const OTP_LIMITS = {
  email: { windowMs: 60 * 60_000, max: 5 },
  ip: { windowMs: 60 * 60_000, max: 20 },
} as const;

export interface AuthOptions {
  /** BETTER_AUTH_SECRET: signs session tokens. */
  readonly secret: string;
  /** BETTER_AUTH_SECRET_PREVIOUS: during a rotation, tokens it signed still sign in (previous-secret.ts). */
  readonly previousSecret?: string | null;
  /** Postgres (#62); null = in memory (local play and the playtest build without a database). */
  readonly db: Db | null;
  /** WEB_ORIGIN: the only browser origin trusted for auth requests; null = none besides the server itself. */
  readonly webOrigin: string | null;
  /** ADR 0011: the origin of the iPhone app's page (APP_ORIGIN), trusted beside `webOrigin`; the server passes it. */
  readonly appOrigin?: string;
  /** Public URL of the server (BETTER_AUTH_URL); null = taken from each request. */
  readonly baseURL?: string | null;
  /** Per-IP limits on (tests turn them off). Default true. */
  readonly rateLimit?: boolean;
  /**
   * #70: shared counters. With them guest sign-ups are limited per trusted client IP (`CLIENT_IP_HEADER`, set by the
   * game server) to 5 an hour and 20 a day, and Better Auth keys its own limits by that IP. Without them (unit tests)
   * the #69 behaviour stays: 5 an hour by `x-forwarded-for`, none without it.
   */
  readonly limits?: RateLimitStore | null;
  /** #109: providers with keys (logins.ts `socialLoginsFromEnv`); none = no social login. */
  readonly socialLogins?: SocialLogins;
  /** #109: sends the email codes; null = email login off (its routes answer 404). */
  readonly emailSender?: EmailSender | null;
  /**
   * #109: whether the user holds a seat in a waiting room or a running match on this process. A guest in a room is
   * not merged into an account (409 `inMatch`): the room keeps the guest's id, so the merged player would lose the
   * seat and the match its user (the same rule as deleting, account-http.ts).
   */
  readonly holdsSeat?: (userId: string) => boolean;
  /**
   * Network audit r7 M2 (spec §25 З393): the same for a seat on the other slot during a rollout, asked with the
   * request's own authorization.
   */
  readonly seatElsewhere?: ((authorization: string) => Promise<boolean>) | null;
  /**
   * Code security r4 L4 (D640): a sign-out also drops the room's memory of that user's sessions (match-room.ts
   * KNOWN_SESSIONS), so a signed-out token cannot come back to a seat while storage is down.
   */
  readonly forgetUser?: (userId: string) => void;
  /** #109 decision 8: a login was linked, or a guest merged into its account (`account_linked`, #100). */
  readonly onLinked?: OnLinked;
}

/**
 * З821: a sign-in needs only the provider's account id, and the game calls no provider API, so the tokens a provider
 * gives are never written. Revoking an Apple sign-in on deletion (App Store) will need its refresh token kept.
 */
const NO_PROVIDER_TOKENS = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
} as const;

/** #109: sign-ins that merge the signed-in guest into an existing account. */
const MERGING_SIGN_INS: ReadonlySet<string> = new Set(['/sign-in/social', '/sign-in/email-otp']);

/**
 * ADR 0011: the page of the iPhone app, whose client lies inside it (apps/ios; Capacitor's default address). It signs in
 * with a bearer token: the session cookie never leaves the site. Any app can use this address in a page of its own, but
 * only for that app's own requests, which carry no session of ours.
 */
export const APP_ORIGIN = 'capacitor://localhost';

/**
 * Browser origins allowed to call the auth routes besides the server's own: WEB_ORIGIN, or outside production with
 * no WEB_ORIGIN the local dev and e2e pages (Vite on another port of localhost).
 */
export function trustedOrigins(webOrigin: string | null, env = process.env['NODE_ENV']): string[] {
  if (webOrigin !== null) return [webOrigin];
  return env === 'production' ? [] : ['http://localhost:*', 'http://127.0.0.1:*'];
}

/** The auth routes' counters drop ended windows every so many requests and hold at most this many, oldest out first. */
const PRUNE_EVERY = 1_000;
const MAX_WINDOWS = 100_000;

/**
 * Counters of Better Auth's own limits (100 requests in 10 s per address and route, 3 for the sign-ins). Its memory
 * storage restarts a count only after a pause as long as the window, so a steady trickle from one address (a mobile
 * carrier, a dorm) added up to 100 and `/get-session` answered 429. Here a window ends on time. The key holds the path
 * as the client sent it, so ended windows go soon and the number of them is capped, as in the library's storage.
 */
export function fixedWindows(maxWindows = MAX_WINDOWS) {
  const windows = new Map<string, { count: number; readonly end: number }>();
  let hits = 0;
  const prune = (now: number): void => {
    for (const [key, w] of windows) if (now >= w.end) windows.delete(key);
    for (const key of windows.keys()) {
      if (windows.size <= maxWindows) break;
      windows.delete(key);
    }
  };
  return {
    /** Counters held now. */
    size: (): number => windows.size,
    consume: (key: string, rule: { readonly window: number; readonly max: number }) => {
      const now = Date.now();
      let w = windows.get(key);
      if (w === undefined || now >= w.end) {
        // Deleted first: the map's order is then the order the windows began in.
        windows.delete(key);
        w = { count: 0, end: now + rule.window * 1000 };
        windows.set(key, w);
      }
      w.count += 1;
      if (++hits % PRUNE_EVERY === 0) prune(now);
      const allowed = w.count <= rule.max;
      return Promise.resolve({
        allowed,
        retryAfter: allowed ? null : Math.ceil((w.end - now) / 1000),
      });
    },
  };
}

/** D88, #70: guest sign-ups of one client IP, both windows in the shared store; throws 429 past either. */
async function guestLimit(store: RateLimitStore, ip: string): Promise<void> {
  const now = Date.now();
  for (const [key, limit] of [
    [`guest-h:${ip}`, LIMITS.guestHour],
    [`guest-d:${ip}`, LIMITS.guestDay],
  ] as const) {
    let allowed = true;
    try {
      allowed = (await store.hit(key, limit.windowMs, limit.max, now)).allowed;
    } catch (e) {
      console.error('rate limit store failed', (e as Error).message);
    }
    if (!allowed) {
      metrics.rateLimited.inc('signup');
      throw new APIError('TOO_MANY_REQUESTS');
    }
  }
}

/** The counter of an address (З821): a keyed hash, so `rate_limits` holds no email. */
export function otpEmailKey(email: string, secret: string): string {
  const hash = createHmac('sha256', secret)
    .update(`otp-e:${email.trim().toLowerCase()}`)
    .digest('hex');
  return `otp-e:${hash}`;
}

/**
 * #109 decision 1, #70: email codes sent, per address and per client IP; throws 429 past either. `secret` is Better
 * Auth's own (`$context`): a rotation only starts the hour's count again.
 */
export async function otpLimit(
  store: RateLimitStore,
  email: string,
  ip: string,
  secret: string,
): Promise<void> {
  const now = Date.now();
  const keys = [
    [otpEmailKey(email, secret), OTP_LIMITS.email],
    ...(isLoopback(ip) ? [] : [[`otp-ip:${ip}`, OTP_LIMITS.ip] as const]),
  ] as const;
  for (const [key, limit] of keys) {
    let allowed = true;
    try {
      allowed = (await store.hit(key, limit.windowMs, limit.max, now)).allowed;
    } catch (e) {
      console.error('rate limit store failed', (e as Error).message);
    }
    if (!allowed) {
      metrics.rateLimited.inc('otp');
      throw new APIError('TOO_MANY_REQUESTS');
    }
  }
}

const emailOf = (body: unknown): string =>
  typeof body === 'object' && body !== null && 'email' in body
    ? String((body as { email: unknown }).email)
    : '';

/**
 * #94 decision 3: `minorUntil` of the anonymous sign-in body, `YYYY-MM-01`, the first day of the month after the
 * 18th birthday month. The youngest allowed player (13 since this month, D148) gets this month 5 years on; one
 * month of slack covers the client's local date. A later date is refused, and so is a past one. Absent = adult (null); anything else = 'invalid'.
 */
export function minorUntilOf(body: unknown, now: Date = new Date()): Date | null | 'invalid' {
  if (typeof body !== 'object' || body === null || !('minorUntil' in body)) return null;
  const v = (body as { minorUntil: unknown }).minorUntil;
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return 'invalid';
  const m = /^(\d{4})-(\d{2})-01$/.exec(v);
  if (m === null) return 'invalid';
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return 'invalid';
  const d = new Date(Date.UTC(year, month - 1, 1));
  const latest = Date.UTC(now.getUTCFullYear() + 5, now.getUTCMonth() + 1, 1);
  if (d.getTime() <= now.getTime() || d.getTime() > latest) return 'invalid';
  return d;
}

function timeZoneOf(body: unknown): unknown {
  return typeof body === 'object' && body !== null && 'timeZone' in body
    ? (body as { timeZone: unknown }).timeZone
    : null;
}

/** #109 decision 1: the email-code plugin. */
function emailCodes(sender: EmailSender) {
  return emailOTP({
    otpLength: OTP_LENGTH,
    expiresIn: OTP_EXPIRES_SEC,
    allowedAttempts: OTP_ATTEMPTS,
    storeOTP: 'hashed',
    // Only existing accounts sign in with a code; a guest links an address through change-email.
    disableSignUp: true,
    changeEmail: { enabled: true },
    sendVerificationOTP: ({ email, otp, type }) => sender(email, otp, type),
  });
}

export function createAuth(options: AuthOptions) {
  const limits = options.rateLimit === false ? null : (options.limits ?? null);
  const sender = options.emailSender ?? null;
  const db = options.db;
  const database =
    options.db === null
      ? memoryAdapter({ users: [], sessions: [], accounts: [], verifications: [] })
      : drizzleAdapter(options.db, {
          provider: 'pg',
          schema: { users, sessions, accounts, verifications },
        });
  return betterAuth({
    secret: options.secret,
    basePath: AUTH_BASE_PATH,
    ...(options.baseURL ? { baseURL: options.baseURL } : {}),
    // Apple answers with a form post from its own origin (Better Auth's Apple guide).
    trustedOrigins: [
      ...trustedOrigins(options.webOrigin),
      ...(options.appOrigin === undefined ? [] : [options.appOrigin]),
      ...(options.socialLogins?.apple === undefined ? [] : ['https://appleid.apple.com']),
    ],
    database,
    user: {
      modelName: 'users',
      additionalFields: {
        nick: { type: 'string', required: true, input: false },
        finishedMatches: {
          type: 'number',
          required: true,
          input: false,
          defaultValue: 0,
        },
        // Bot ladder (#97): the match end moves it, Settings set the lock (profile.ts); never client input here.
        botLevel: { type: 'string', required: false, input: false, defaultValue: 'easy' },
        botLevelLock: { type: 'string', required: false, input: false },
        botLossStreak: { type: 'number', required: false, input: false, defaultValue: 0 },
        // #94: set from the sign-in body by the create hook below, after validation; never other client input.
        minorUntil: { type: 'date', required: false, input: false },
        // #110: the #1234 next to the nick (friends/friends.ts draws it); read for the room's `players`.
        tag: { type: 'number', required: false, input: false },
        // #109: account deletion and the weekly-meta time zone; set only by the server (accounts/).
        deletionAt: { type: 'date', required: false, input: false },
        timeZone: {
          type: 'string',
          required: false,
          input: false,
          defaultValue: DEFAULT_TIME_ZONE,
        },
        timeZoneNext: { type: 'string', required: false, input: false },
        timeZoneNextAt: { type: 'date', required: false, input: false },
        timeZoneChangedAt: { type: 'date', required: false, input: false },
        // #109 part 2: when the guest linked a login; guests merged into this account (D165).
        linkedAt: { type: 'date', required: false, input: false },
        guestMerges: { type: 'number', required: false, input: false, defaultValue: 0 },
        // #110: «Показувати, що я в мережі» (friends/http.ts).
        showOnline: { type: 'boolean', required: false, input: false, defaultValue: true },
        // #118: the app language for server texts; set through /api/profile/locale.
        locale: { type: 'string', required: false, input: false },
        // D313: set only by moderation (friends/moderation.ts).
        nickLockedUntil: { type: 'date', required: false, input: false },
        suspendedUntil: { type: 'date', required: false, input: false },
      },
    },
    session: {
      modelName: 'sessions',
      expiresIn: SESSION_EXPIRES_SEC,
      updateAge: SESSION_UPDATE_AGE_SEC,
    },
    socialProviders: { ...options.socialLogins },
    account: {
      modelName: 'accounts',
      // D88, #109 decision 1: linking only from a signed-in session (linkSocial). A guest's address is a placeholder,
      // so a provider's address differs by design; safe only together with disableImplicitLinking (tested together).
      accountLinking: {
        enabled: true,
        disableImplicitLinking: true,
        allowDifferentEmails: true,
        trustedProviders: [],
      },
    },
    verification: { modelName: 'verifications' },
    ...(limits === null
      ? {}
      : { advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } } }),
    rateLimit: {
      enabled: options.rateLimit ?? true,
      customStorage: fixedWindows(),
      customRules:
        limits !== null
          ? { '/sign-in/anonymous': false }
          : {
              // Keyed by the address the proxy forwards (Caddy, Fly). Without one every guest would share a single
              // bucket, so the limit waits for #70's trusted client IP instead.
              '/sign-in/anonymous': (request) =>
                request.headers.get('x-forwarded-for') === null
                  ? false
                  : { window: 60 * 60, max: GUEST_SIGNUPS_PER_HOUR },
            },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // The server's own calls (auth.api without a request, accounts/link-email.ts) are not client routes: they
        // skip this gate and its limits, so each such caller validates its input and applies its own limits.
        if (ctx.request === undefined) return;
        const email = sender !== null && EMAIL_AUTH_PATHS.has(ctx.path);
        if (!OPEN_AUTH_PATHS.has(ctx.path) && !email) throw new APIError('NOT_FOUND');
        if (
          ctx.path === '/email-otp/send-verification-otp' &&
          (ctx.body as { type?: unknown } | undefined)?.type !== 'sign-in'
        ) {
          throw new APIError('NOT_FOUND');
        }
        // Code security r4 L3 (D639): without a cookie Better Auth checks no origin on a sign-out, so another site's
        // form could clear the fallback sign-in cookie. A browser's sign-out from an untrusted page is refused.
        const origin = ctx.headers?.get('origin') ?? null;
        if (ctx.path === '/sign-out' && origin !== null && !ctx.context.isTrustedOrigin(origin)) {
          throw new APIError('FORBIDDEN', { message: 'origin' });
        }
        if (ctx.path === '/sign-out' && options.forgetUser !== undefined) {
          // By the bearer token or the session cookie, as Better Auth itself signs out.
          const bearer = /^Bearer (\S+)$/i.exec(ctx.headers?.get('authorization') ?? '')?.[1];
          const raw =
            bearer === undefined
              ? ctx.getCookie(ctx.context.authCookies.sessionToken.name)
              : decodeURIComponent(bearer);
          const token = raw?.split('.')[0];
          if (token !== undefined && token !== '') {
            try {
              const s = await ctx.context.internalAdapter.findSession(token);
              if (s !== null) options.forgetUser(s.user.id);
            } catch {
              // Storage down: the sign-out fails the same way, and the session stays until it can be ended.
            }
          }
        }
        if (ctx.path === '/sign-in/anonymous' && minorUntilOf(ctx.body) === 'invalid') {
          throw new APIError('BAD_REQUEST', { message: 'minorUntil' });
        }
        const ip = ctx.headers?.get(CLIENT_IP_HEADER) ?? 'unknown';
        if (limits !== null && ctx.path === '/sign-in/anonymous' && !isLoopback(ip)) {
          await guestLimit(limits, ip);
        }
        if (limits !== null && ctx.path === '/email-otp/send-verification-otp') {
          await otpLimit(limits, emailOf(ctx.body), ip, ctx.context.secret);
        }
        if (options.holdsSeat !== undefined && MERGING_SIGN_INS.has(ctx.path)) {
          // Plugin hooks (bearer) have not run yet: read the bearer token itself. A refusal only, so the token's
          // signature is not needed: holding the token is what a guest is.
          const bearerToken = /^Bearer (\S+)$/i.exec(ctx.headers?.get('authorization') ?? '')?.[1];
          // Without one (З1030) the guest may still be in this address's cookie, which the plugin merges from (З331).
          const kept =
            bearerToken === undefined
              ? ctx.getCookie(ctx.context.authCookies.sessionToken.name)
              : decodeURIComponent(bearerToken);
          const token = kept?.split('.')[0];
          const current =
            token === undefined || token === ''
              ? null
              : await ctx.context.internalAdapter.findSession(token);
          if (current?.user['isAnonymous'] === true && options.holdsSeat(current.user.id)) {
            throw new APIError('CONFLICT', { message: 'inMatch' });
          }
          const authorization = ctx.headers?.get('authorization') ?? null;
          if (
            current?.user['isAnonymous'] === true &&
            options.seatElsewhere != null &&
            authorization !== null &&
            (await options.seatElsewhere(authorization))
          ) {
            throw new APIError('CONFLICT', { message: 'inMatch' });
          }
        }
      }),
      // З331: the room and the server's own checks renew the session in the database, so Better Auth's own cookie
      // refresh (on a `/get-session` past `updateAge`) rarely runs and the cookie died 180 days after the sign-in. The
      // page's own `/get-session` now renews the cookie each time, for the session it asked with.
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.request === undefined || ctx.path !== '/get-session') return;
        // Only the page on this address: a same-origin GET carries no Origin; another site's fetch always does.
        const origin = ctx.request.headers.get('origin');
        if (origin !== null && !sameHost(origin, ctx.request.headers.get('host'))) return;
        const session = (
          ctx.context.returned as { session?: { token?: unknown; expiresAt?: unknown } } | null
        )?.session;
        const token = session?.token;
        if (typeof token !== 'string' || token === '') return;
        const expires = new Date(String(session?.expiresAt)).getTime();
        const left = Math.floor((expires - Date.now()) / 1000);
        if (!(left > 0)) return;
        const c = ctx.context.authCookies.sessionToken;
        await ctx.setSignedCookie(c.name, token, ctx.context.secret, {
          ...c.attributes,
          maxAge: left,
        });
      }),
    },
    databaseHooks: {
      account: {
        // A later sign-in updates the row with fresh tokens: dropped the same way.
        update: { before: async () => ({ data: NO_PROVIDER_TOKENS }) },
        create: {
          before: async () => ({ data: NO_PROVIDER_TOKENS }),
          // #109 decision 2: a login linked to a guest makes it an account with the same id (seats, ledger, ladder
          // and history stay); the nick stays too (D90).
          after: async (account, ctx) => {
            const method = LinkMethod.safeParse(account.providerId);
            if (method.success)
              options.onLinked?.(account.userId, { method: method.data, merged_guest: false });
            if (ctx === null || ctx === undefined) return;
            const user = await ctx.context.internalAdapter.findUserById(account.userId);
            if (user === null || (user as { isAnonymous?: unknown }).isAnonymous !== true) return;
            await ctx.context.internalAdapter.updateUser(account.userId, {
              isAnonymous: false,
              linkedAt: new Date(),
            });
          },
        },
      },
      user: {
        create: {
          // The nick is drawn once with the name: a guest's display name is its nick (D31).
          before: async (user, ctx) => {
            const nick = typeof user['nick'] === 'string' ? user['nick'] : user.name;
            const signIn = ctx?.path === '/sign-in/anonymous';
            const minor = signIn ? minorUntilOf(ctx.body) : null;
            // #109 decision 6: the client's zone if it is a known IANA name, else the default.
            const zone = signIn ? validTimeZone(timeZoneOf(ctx.body)) : null;
            return {
              data: {
                ...user,
                nick,
                // #110 (D183, D191): a 13–17 player's online status starts hidden.
                ...(minor instanceof Date ? { minorUntil: minor, showOnline: false } : {}),
                timeZone: zone ?? DEFAULT_TIME_ZONE,
              },
            };
          },
        },
      },
    },
    telemetry: { enabled: false },
    plugins: [
      anonymous({
        // The guest goes inside the merge transaction below, never on its own.
        disableDeleteAnonymousUser: true,
        // #109 decision 2 (D165): a guest signed in with a login that already has an account: the account absorbs
        // the guest. Only guest → account; an account is never merged (merge.ts refuses).
        onLinkAccount: async ({ anonymousUser, newUser, ctx }) => {
          if (db === null) return;
          // З331: on one address the guest's session cookie reaches the provider's callback, so the plugin merges here,
          // before `done` (accounts/social.ts) can refuse a guest in a room. The same rule holds here: no merge; `done`
          // then answers `inMatch` and ends the new session.
          if (options.holdsSeat?.(anonymousUser.user.id) === true) return;
          const result = await mergeGuestInto(db, anonymousUser.user.id, newUser.user.id);
          if (result !== 'merged' && result !== 'same') {
            console.warn('guest merge refused', result);
          }
          const method = mergeMethodOf(ctx.path, ctx.params, ctx.body);
          if (result === 'merged' && method !== null)
            options.onLinked?.(newUser.user.id, { method, merged_guest: true });
        },
        generateName: (ctx) =>
          generateNick(nickLocale(ctx.request?.headers.get('accept-language'))),
      }),
      ...(options.previousSecret ? [previousSecret(options.previousSecret)] : []),
      bearer(),
      // Email login exists only with a sender (#209); without one there is no plugin and no route.
      ...(sender === null ? [] : [emailCodes(sender)]),
    ],
  });
}

export type GameAuth = ReturnType<typeof createAuth>;

/** The signed-in user of a bearer token, or null when the token is missing, forged or expired. */
export async function userOfToken(
  auth: GameAuth,
  token: string | null | undefined,
): Promise<{
  readonly id: string;
  readonly nick: string;
  readonly finishedMatches: number;
} | null> {
  const u = await seatUserOfToken(auth, token);
  return u === null ? null : { id: u.id, nick: u.nick, finishedMatches: u.finishedMatches };
}

/** `userOfToken` plus the bot level of the user's solo matches (#97: lock, else the earned ladder level). */
export async function seatUserOfToken(
  auth: GameAuth,
  token: string | null | undefined,
): Promise<{
  readonly id: string;
  readonly nick: string;
  readonly finishedMatches: number;
  readonly botLevel: BotLevel;
  readonly tag: number | null;
  /** 13–17 (D191): the nick is not shown to other players. */
  readonly minor: boolean;
  /** D313: suspended by moderation now (no joins). */
  readonly suspended: boolean;
} | null> {
  if (token === null || token === undefined || token === '') return null;
  const session = await auth.api.getSession({
    headers: new Headers({ authorization: `Bearer ${token}` }),
  });
  // #109: an account waiting for its deletion cannot play until it cancels.
  if (session === null || isDeleting(session.user)) return null;
  return {
    id: session.user.id,
    nick: session.user.nick,
    finishedMatches: session.user.finishedMatches,
    botLevel: botLevelView(session.user).effective,
    tag: typeof session.user.tag === 'number' ? session.user.tag : null,
    minor: isMinor(session.user, new Date()),
    suspended: isSuspended(session.user, new Date()),
  };
}

/** D313: a suspension by moderation holds now. */
export function isSuspended(
  user: { suspendedUntil?: Date | string | null | undefined },
  now: Date,
): boolean {
  return user.suspendedUntil != null && new Date(user.suspendedUntil) > now;
}
