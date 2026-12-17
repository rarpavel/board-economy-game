/**
 * Guest identity (spec #69; spec v9 §12 «Акаунт» D31, «Кімната» D86, D87; §16 «Акаунти й клієнти» D88, D90; ADR
 * 0001). Better Auth runs in the game server's process with only the `anonymous` plugin (a guest at once) and the
 * `bearer` plugin (the web client is cross-site and the apps have no cookies, so the session token travels in the
 * Authorization header). Email, password and social sign-in stay off until #109; account linking keeps Better
 * Auth's safe default (no implicit linking by email).
 */
import { metrics } from '../metrics.ts';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { anonymous, bearer } from 'better-auth/plugins';
import { CLIENT_IP_HEADER, isLoopback, LIMITS, type RateLimitStore } from '../rate-limit.ts';
import type { BotLevel } from '@rollisle/bots';
import type { Db } from '../db/client.ts';
import { botLevelView } from '../profile.ts';
import { accounts, sessions, users, verifications } from '../db/auth-schema.ts';
import { generateNick, nickLocale } from './nick.ts';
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
]);

export interface AuthOptions {
  /** BETTER_AUTH_SECRET: signs session tokens. */
  readonly secret: string;
  /** Postgres (#62); null = in memory (local play and the playtest build without a database). */
  readonly db: Db | null;
  /** WEB_ORIGIN: the only browser origin trusted for auth requests; null = none besides the server itself. */
  readonly webOrigin: string | null;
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
}

/**
 * Browser origins allowed to call the auth routes besides the server's own: WEB_ORIGIN, or outside production with
 * no WEB_ORIGIN the local dev and e2e pages (Vite on another port of localhost).
 */
export function trustedOrigins(webOrigin: string | null, env = process.env['NODE_ENV']): string[] {
  if (webOrigin !== null) return [webOrigin];
  return env === 'production' ? [] : ['http://localhost:*', 'http://127.0.0.1:*'];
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

export function createAuth(options: AuthOptions) {
  const limits = options.rateLimit === false ? null : (options.limits ?? null);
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
    trustedOrigins: trustedOrigins(options.webOrigin),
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
      },
    },
    session: {
      modelName: 'sessions',
      expiresIn: SESSION_EXPIRES_SEC,
      updateAge: SESSION_UPDATE_AGE_SEC,
    },
    account: { modelName: 'accounts' },
    verification: { modelName: 'verifications' },
    ...(limits === null
      ? {}
      : { advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } } }),
    rateLimit: {
      enabled: options.rateLimit ?? true,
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
        if (!OPEN_AUTH_PATHS.has(ctx.path)) throw new APIError('NOT_FOUND');
        if (ctx.path === '/sign-in/anonymous' && minorUntilOf(ctx.body) === 'invalid') {
          throw new APIError('BAD_REQUEST', { message: 'minorUntil' });
        }
        const ip = ctx.headers?.get(CLIENT_IP_HEADER) ?? 'unknown';
        if (limits !== null && ctx.path === '/sign-in/anonymous' && !isLoopback(ip)) {
          await guestLimit(limits, ip);
        }
      }),
    },
    databaseHooks: {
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
                ...(minor instanceof Date ? { minorUntil: minor } : {}),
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
        disableDeleteAnonymousUser: true,
        generateName: (ctx) =>
          generateNick(nickLocale(ctx.request?.headers.get('accept-language'))),
      }),
      bearer(),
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
  };
}
