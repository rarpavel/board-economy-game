/** #70: guest sign-ups per trusted client IP through the shared store (5 an hour, 20 a day, D88). */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CLIENT_IP_HEADER, LIMITS, MemoryRateLimitStore } from '../rate-limit.ts';
import { createGameServer } from '../server.ts';
import { AUTH_BASE_PATH, createAuth } from './auth.ts';

const PORT = 32_000 + (process.pid % 1000);
const BASE = `http://127.0.0.1:${PORT}${AUTH_BASE_PATH}`;
const IP_HEADER = 'x-test-client-ip';
const SECRET = 'test-secret-0123456789-abcdefghijklmnop';

let server: Server;
let n = 0;
const freshIp = (): string => `203.0.113.${++n}`;

const signIn = (ip: string, forged?: string): Promise<Response> =>
  fetch(`${BASE}/sign-in/anonymous`, {
    method: 'POST',
    headers: { [IP_HEADER]: ip, ...(forged === undefined ? {} : { [CLIENT_IP_HEADER]: forged }) },
  });

beforeAll(async () => {
  const limits = new MemoryRateLimitStore();
  const auth = createAuth({ secret: SECRET, db: null, webOrigin: null, limits });
  server = createGameServer({ auth, webOrigin: null, ipPolicy: { header: IP_HEADER }, limits });
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

describe('guest sign-in limit (#70)', () => {
  it(`${LIMITS.guestHour.max} guests an hour per IP, then 429; another IP still signs in`, async () => {
    const ip = freshIp();
    for (let i = 0; i < LIMITS.guestHour.max; i++) {
      // A forged trusted header changes nothing: the server overwrites it.
      expect((await signIn(ip, freshIp())).status).toBe(200);
    }
    expect((await signIn(ip)).status).toBe(429);
    expect((await signIn(freshIp())).status).toBe(200);
  });

  it('loopback is not limited (local dev and test harnesses)', async () => {
    for (let i = 0; i <= LIMITS.guestHour.max; i++) {
      expect((await signIn('127.0.0.1')).status).toBe(200);
    }
  });
});
