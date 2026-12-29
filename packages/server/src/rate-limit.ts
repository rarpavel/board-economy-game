/** Token bucket per socket (spec v9 §16 D83: 10 messages per second, bursts of 20). */
export const RATE_PER_SEC = 10;
export const BURST = 20;

export class TokenBucket {
  private tokens: number;
  private at: number;

  private readonly ratePerSec: number;
  private readonly burst: number;

  constructor(now: number, ratePerSec = RATE_PER_SEC, burst = BURST) {
    this.ratePerSec = ratePerSec;
    this.burst = burst;
    this.tokens = burst;
    this.at = now;
  }

  /** Takes one token at time `now` (ms); false = over the limit. */
  take(now: number): boolean {
    const elapsed = Math.max(0, now - this.at);
    this.at = now;
    this.tokens = Math.min(this.burst, this.tokens + (elapsed * this.ratePerSec) / 1000);
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/**
 * Shared counters (#70, D88): one fixed window per key, kept in Postgres so every server process sees the same count
 * (`PgRateLimitStore`); Redis replaces it with the second machine (D189). `hit` counts a request; `peek` only reads.
 */
export interface RateLimitStore {
  hit(key: string, windowMs: number, max: number, now: number): Promise<RateLimitResult>;
  peek(key: string, windowMs: number, max: number, now: number): Promise<RateLimitResult>;
}

export interface RateLimitResult {
  readonly allowed: boolean;
  /** 0 when allowed; otherwise until the window ends. */
  readonly retryAfterMs: number;
}

/** A fixed window as stored: `count` requests since `start`. */
export function windowResult(
  count: number,
  start: number,
  windowMs: number,
  max: number,
  now: number,
): RateLimitResult {
  const allowed = count <= max;
  return { allowed, retryAfterMs: allowed ? 0 : Math.max(0, start + windowMs - now) };
}

/** In-process store: unit tests, and a server without a database (one process). */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly windows = new Map<string, { count: number; start: number }>();

  hit(key: string, windowMs: number, max: number, now: number): Promise<RateLimitResult> {
    let w = this.windows.get(key);
    if (w === undefined || now - w.start >= windowMs) {
      w = { count: 0, start: now };
      this.windows.set(key, w);
    }
    w.count += 1;
    return Promise.resolve(windowResult(w.count, w.start, windowMs, max, now));
  }

  peek(key: string, windowMs: number, max: number, now: number): Promise<RateLimitResult> {
    const w = this.windows.get(key);
    if (w === undefined || now - w.start >= windowMs)
      return Promise.resolve(windowResult(0, now, windowMs, max, now));
    // The next request would be number count + 1.
    return Promise.resolve(windowResult(w.count + 1, w.start, windowMs, max, now));
  }

  /** Drops windows older than `olderThanMs` (the store of a long-running process without a database). */
  prune(now: number, olderThanMs: number): void {
    for (const [k, w] of this.windows) if (now - w.start >= olderThanMs) this.windows.delete(k);
  }
}

const MIN = 60_000;
const HOUR = 60 * MIN;

/** #70 limits (operational numbers, not game rules; spec 70 decision 3). */
export const LIMITS = {
  /** Join by code attempts per IP. */
  codeJoin: { windowMs: 10 * MIN, max: 40 },
  /**
   * Join by code to a code with no room, per IP (code guessing). Friends on one Wi‑Fi share it (scenario audit r1
   * H-4): 30 misses per window against 25^6 ≈ 2.4·10^8 codes still make a guess at any one live room hopeless.
   */
  codeMiss: { windowMs: 10 * MIN, max: 30 },
  createIp: { windowMs: 10 * MIN, max: 10 },
  createUser: { windowMs: 10 * MIN, max: 5 },
  /**
   * D88: guest sign-ups per IP. A full room of new players on one Wi‑Fi, a dorm or a mobile carrier's shared address
   * must fit (scenario audit r1 H-4: 5 an hour ran out at the sixth device).
   */
  guestHour: { windowMs: HOUR, max: 20 },
  guestDay: { windowMs: 24 * HOUR, max: 60 },
  spectate: { windowMs: 10 * MIN, max: 30 },
} as const;

/**
 * Seat joins by match id per IP (rejoin, «Покликати друга», rematch). Generous: a client retries a rejoin about 20
 * times in 2 minutes after a restart, and several players can share one address; a 429 ends the rejoin.
 */
export const REJOIN_LIMIT = { windowMs: 10 * MIN, max: 600 } as const;

/** «Покликати друга» joins (joinById with an invite) per IP: a friend opens one link, a few tries at most. */
export const INVITE_JOIN_LIMIT = { windowMs: 10 * MIN, max: 20 } as const;

/**
 * Challenges (spec §25 З950) per user and per IP: «Ще раз» after a quick failure must not run out, nor use up the
 * rooms with friends.
 */
export const CHALLENGE_LIMIT = { windowMs: 10 * MIN, max: 30 } as const;

/** Open WebSockets per IP on one process at a time. */
export const MAX_SOCKETS_PER_IP = 20;

/**
 * Header the server sets on every HTTP request and upgrade with the client IP it trusts (`clientIp`), replacing any
 * value the client sent; Better Auth and the matchmaking limits read it.
 */
export const CLIENT_IP_HEADER = 'x-rollisle-client-ip';

/** Where the client IP comes from (spec 70 decision 1). */
export interface IpPolicy {
  /** A header our own proxy sets and the client cannot (fly-client-ip on Fly), or null = the socket address. */
  readonly header: string | null;
}

/**
 * On Fly (`FLY_APP_NAME`) the proxy's `fly-client-ip`; behind another proxy of ours the header named by
 * CLIENT_IP_HEADER (the playtest VPS: Caddy's `x-forwarded-for`, rightmost value); otherwise the socket address.
 */
export function ipPolicy(env: Readonly<Record<string, string | undefined>>): IpPolicy {
  if (env['FLY_APP_NAME'] !== undefined && env['FLY_APP_NAME'] !== '')
    return { header: 'fly-client-ip' };
  const h = env['CLIENT_IP_HEADER']?.trim().toLowerCase();
  return { header: h === undefined || h === '' ? null : h };
}

/** The client IP of a request by the policy; the rightmost value of a list header is the one our proxy added. */
export function clientIp(
  headers: Readonly<Record<string, string | string[] | undefined>>,
  remoteAddress: string | undefined,
  policy: IpPolicy,
): string {
  if (policy.header !== null) {
    const raw = headers[policy.header];
    const value = Array.isArray(raw) ? raw[raw.length - 1] : raw;
    const last = value?.split(',').pop()?.trim();
    if (last !== undefined && last !== '') return ipKey(last);
  }
  return ipKey(remoteAddress ?? 'unknown');
}

/**
 * Requests from this machine (local play, the e2e and kill -9 harnesses, health checks) are not limited by IP: our
 * proxies are never loopback (Fly sets fly-client-ip, Caddy reaches the server over the compose network).
 */
export function isLoopback(ip: string): boolean {
  return ip === '::1' || ip === '0:0:0:0::/64' || /^127\./.test(ip);
}

/** IPv4 as is (also from an IPv4-mapped IPv6 address); IPv6 by its /64, so one home network is one key. */
export function ipKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1] !== undefined) return mapped[1];
  if (!ip.includes(':')) return ip;
  const [head = '', tail = ''] = ip.toLowerCase().split('%')[0]?.split('::') ?? [];
  const left = head === '' ? [] : head.split(':');
  const right = tail === '' ? [] : tail.split(':');
  const full = ip.includes('::')
    ? [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
    : left;
  return `${full
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}
