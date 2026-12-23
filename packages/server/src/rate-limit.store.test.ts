/** #70: the shared counters (in-memory store), the client IP and every row of the limits table at its boundary. */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  clientIp,
  ipKey,
  ipPolicy,
  isLoopback,
  LIMITS,
  MemoryRateLimitStore,
  type RateLimitStore,
} from './rate-limit.ts';

/** max allowed, max + 1 refused (with the wait), allowed again once the window is over. */
async function boundary(
  store: RateLimitStore,
  key: string,
  limit: { windowMs: number; max: number },
) {
  const t0 = 1_000_000;
  for (let i = 0; i < limit.max; i++) {
    expect((await store.hit(key, limit.windowMs, limit.max, t0 + i)).allowed).toBe(true);
  }
  const over = await store.hit(key, limit.windowMs, limit.max, t0 + limit.max);
  expect(over.allowed).toBe(false);
  expect(over.retryAfterMs).toBe(limit.windowMs - limit.max);
  expect((await store.hit(key, limit.windowMs, limit.max, t0 + limit.windowMs)).allowed).toBe(true);
}

describe('limits table (spec 70 decision 3)', () => {
  for (const [name, limit] of Object.entries(LIMITS)) {
    it(`${name}: ${limit.max} per ${limit.windowMs / 60_000} min`, async () => {
      await boundary(new MemoryRateLimitStore(), `${name}:203.0.113.1`, limit);
    });
  }

  it('the numbers of the spec', () => {
    expect(LIMITS).toEqual({
      codeJoin: { windowMs: 600_000, max: 40 },
      codeMiss: { windowMs: 600_000, max: 30 },
      createIp: { windowMs: 600_000, max: 10 },
      createUser: { windowMs: 600_000, max: 5 },
      guestHour: { windowMs: 3_600_000, max: 20 },
      guestDay: { windowMs: 86_400_000, max: 60 },
      spectate: { windowMs: 600_000, max: 30 },
    });
  });
});

describe('MemoryRateLimitStore', () => {
  it('over any request sequence no key gets more than max allowed in a window', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.tuple(fc.integer({ min: 0, max: 2 }), fc.integer({ min: 0, max: 400 })), {
          maxLength: 200,
        }),
        fc.integer({ min: 1, max: 5 }),
        async (steps, max) => {
          const store = new MemoryRateLimitStore();
          const windowMs = 1000;
          let now = 0;
          // Fixed windows, as stored: a window opens at the first request after the last one ended.
          const window = new Map<number, { start: number; allowed: number }>();
          for (const [k, dt] of steps) {
            now += dt;
            let w = window.get(k);
            if (w === undefined || now - w.start >= windowMs) {
              w = { start: now, allowed: 0 };
              window.set(k, w);
            }
            if ((await store.hit(`k${k}`, windowMs, max, now)).allowed) w.allowed += 1;
            expect(w.allowed).toBeLessThanOrEqual(max);
          }
        },
      ),
    );
  });

  it('peek reads without counting', async () => {
    const store = new MemoryRateLimitStore();
    expect((await store.peek('k', 1000, 1, 0)).allowed).toBe(true);
    await store.hit('k', 1000, 1, 0);
    expect((await store.peek('k', 1000, 1, 10)).allowed).toBe(false);
    expect((await store.peek('k', 1000, 1, 10)).retryAfterMs).toBe(990);
    expect((await store.peek('k', 1000, 1, 1000)).allowed).toBe(true);
  });
});

describe('client IP (spec 70 decision 1)', () => {
  const forged = { 'fly-client-ip': '198.51.100.7', 'x-forwarded-for': '198.51.100.8' };

  it('fly-client-ip is trusted only with FLY_APP_NAME set', () => {
    expect(ipPolicy({ FLY_APP_NAME: 'rollisle' })).toEqual({ header: 'fly-client-ip' });
    expect(clientIp(forged, '10.0.0.2', ipPolicy({ FLY_APP_NAME: 'rollisle' }))).toBe(
      '198.51.100.7',
    );
    // Without it a forged header does not change the key.
    expect(clientIp(forged, '10.0.0.2', ipPolicy({}))).toBe('10.0.0.2');
    expect(clientIp(forged, '10.0.0.2', ipPolicy({ FLY_APP_NAME: '' }))).toBe('10.0.0.2');
  });

  it('behind our own proxy: the last value of the header it sets', () => {
    const policy = ipPolicy({ CLIENT_IP_HEADER: 'X-Forwarded-For' });
    expect(policy).toEqual({ header: 'x-forwarded-for' });
    expect(clientIp({ 'x-forwarded-for': '1.2.3.4, 198.51.100.9' }, '172.18.0.3', policy)).toBe(
      '198.51.100.9',
    );
    expect(clientIp({}, '172.18.0.3', policy)).toBe('172.18.0.3');
  });

  it('IPv6 by its /64; IPv4-mapped as IPv4; loopback is local', () => {
    expect(ipKey('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64');
    expect(ipKey('2001:db8:1:2:ffff::1')).toBe(ipKey('2001:db8:1:2::9'));
    expect(ipKey('2001:0db8::1')).toBe('2001:db8:0:0::/64');
    expect(ipKey('::ffff:203.0.113.5')).toBe('203.0.113.5');
    expect(isLoopback(ipKey('::1'))).toBe(true);
    expect(isLoopback(ipKey('127.0.0.1'))).toBe(true);
    expect(isLoopback(ipKey('::ffff:127.0.0.1'))).toBe(true);
    expect(isLoopback('203.0.113.5')).toBe(false);
  });
});
