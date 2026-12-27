/**
 * Spec §25 З331: moving a session by code and the page's own `/get-session` leave the session cookie that brings a
 * player back after a localStorage wipe (З330); only for a request of the page on this address.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { createGameServer } from '../server.ts';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from './auth.ts';
import { SESSION_CLAIM_PATH, SESSION_TRANSFER_PATH } from './session-transfer.ts';

const PORT = 11_000 + (process.pid % 1000);
const ROOT = `http://127.0.0.1:${PORT}`;
const IP_HEADER = 'x-test-client-ip';
const SECRET = 'test-secret-0123456789-abcdefghijklmnop';

let server: Server;
let auth: GameAuth;
let n = 0;
const freshIp = (): string => `203.0.113.${++n}`;

async function guest(): Promise<string> {
  const res = await fetch(`${ROOT}${AUTH_BASE_PATH}/sign-in/anonymous`, {
    method: 'POST',
    headers: { [IP_HEADER]: freshIp() },
  });
  return ((await res.json()) as { token: string }).token;
}

/** The `name=value` of the session cookie a response sets, or null. */
function sessionCookieOf(res: Response): string | null {
  const c = res.headers.getSetCookie().find((h) => /session_token=[^;]/.test(h));
  return c === undefined ? null : (c.split(';')[0] ?? null);
}

async function userIdByCookie(cookie: string): Promise<string | null> {
  const res = await fetch(`${ROOT}${AUTH_BASE_PATH}/get-session`, { headers: { cookie } });
  return ((await res.json()) as { user?: { id: string } } | null)?.user?.id ?? null;
}

async function transferCode(token: string): Promise<string> {
  const res = await fetch(`${ROOT}${SESSION_TRANSFER_PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, [IP_HEADER]: freshIp() },
  });
  return ((await res.json()) as { code: string }).code;
}

const claim = (code: string, origin?: string): Promise<Response> =>
  fetch(`${ROOT}${SESSION_CLAIM_PATH}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [IP_HEADER]: freshIp(),
      ...(origin === undefined ? {} : { origin }),
    },
    body: JSON.stringify({ code }),
  });

beforeAll(async () => {
  const limits = new MemoryRateLimitStore();
  auth = createAuth({ secret: SECRET, db: null, webOrigin: null, limits });
  server = createGameServer({ auth, webOrigin: null, ipPolicy: { header: IP_HEADER }, limits });
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

describe('З331: the session cookie', () => {
  it('a claim from the page on this address sets a cookie Better Auth reads as the claimed session', async () => {
    const old = await guest();
    const me = await auth.api.getSession({
      headers: new Headers({ authorization: `Bearer ${old}` }),
    });
    const res = await claim(await transferCode(old), ROOT);
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };
    const cookie = sessionCookieOf(res);
    expect(cookie).not.toBeNull();
    expect(decodeURIComponent(cookie ?? '')).toContain(`=${token}.`);
    expect(await userIdByCookie(cookie ?? '')).toBe(me?.user.id);
    const attrs = res.headers.getSetCookie().join(';');
    expect(attrs).toMatch(/HttpOnly/i);
    expect(attrs).toMatch(/Max-Age=15552000/);
  });

  it('a claim from another site or without Origin sets no cookie (the token still comes back)', async () => {
    const foreign = await claim(await transferCode(await guest()), 'https://evil.example');
    expect(foreign.status).toBe(200);
    expect(sessionCookieOf(foreign)).toBeNull();
    const bare = await claim(await transferCode(await guest()));
    expect(bare.status).toBe(200);
    expect(sessionCookieOf(bare)).toBeNull();
  });

  it("the page's own get-session renews the cookie of the session it asked with", async () => {
    const token = await guest();
    const res = await fetch(`${ROOT}${AUTH_BASE_PATH}/get-session`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const cookie = sessionCookieOf(res);
    expect(decodeURIComponent(cookie ?? '')).toContain(`=${token}.`);
    // Until the session itself ends, not 180 days from now.
    const age = Number(/Max-Age=(\d+)/.exec(res.headers.getSetCookie().join(';'))?.[1]);
    expect(age).toBeGreaterThan(15552000 - 120);
    expect(age).toBeLessThanOrEqual(15552000);
  });

  it("another site's get-session with a token renews nothing (no login CSRF through the renewal)", async () => {
    const token = await guest();
    const res = await fetch(`${ROOT}${AUTH_BASE_PATH}/get-session`, {
      headers: { authorization: `Bearer ${token}`, origin: 'https://evil.example' },
    });
    expect(res.status).toBe(200);
    expect(sessionCookieOf(res)).toBeNull();
    const own = await fetch(`${ROOT}${AUTH_BASE_PATH}/get-session`, {
      headers: { authorization: `Bearer ${token}`, origin: ROOT },
    });
    expect(sessionCookieOf(own)).not.toBeNull();
  });

  it('get-session without a session sets no cookie', async () => {
    const res = await fetch(`${ROOT}${AUTH_BASE_PATH}/get-session`);
    expect(await res.json()).toBeNull();
    expect(sessionCookieOf(res)).toBeNull();
  });
});
