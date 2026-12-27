/**
 * Scenario audit r5 group 5 M-2 (З370): POST /api/me/minor takes a 13–17 answer of the age step for a player who came
 * back by cookie, and never makes a player older (in-memory auth).
 */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from './auth/auth.ts';
import { ME_MINOR_PATH } from './profile.ts';
import { createGameServer } from './server.ts';

const PORT = 26_000 + (process.pid % 1000);
const HOST = `http://127.0.0.1:${PORT}`;

let auth: GameAuth;
let server: Server;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
    rateLimit: false,
  });
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

/** The first day of the month `months` from now, as the age step writes it. */
function monthAhead(months: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

async function guest(minorUntil?: string): Promise<string> {
  const res = await fetch(`${HOST}${AUTH_BASE_PATH}/sign-in/anonymous`, {
    method: 'POST',
    ...(minorUntil === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ minorUntil }) }),
  });
  return ((await res.json()) as { token: string }).token;
}

const post = (token: string | null, body: string): Promise<Response> =>
  fetch(`${HOST}${ME_MINOR_PATH}`, {
    method: 'POST',
    headers: {
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      'content-type': 'application/json',
    },
    body,
  });

async function user(token: string): Promise<{ minorUntil?: string | null; showOnline?: boolean }> {
  const res = await fetch(`${HOST}${AUTH_BASE_PATH}/get-session`, {
    headers: { authorization: `Bearer ${token}` },
  });
  return ((await res.json()) as { user: { minorUntil?: string | null; showOnline?: boolean } })
    .user;
}

describe('POST /api/me/minor', () => {
  it('an adult record takes the 13–17 answer and hides the online status', async () => {
    const token = await guest();
    const until = monthAhead(24);
    const res = await post(token, JSON.stringify({ minorUntil: until }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { policy: { purchaseAllowed: boolean } }).policy).toMatchObject({
      purchaseAllowed: false,
      onlineStatus: 'off-locked',
    });
    const u = await user(token);
    expect(new Date(String(u.minorUntil)).toISOString().slice(0, 10)).toBe(until);
    expect(u.showOnline).toBe(false);
  });

  it('an earlier month never shortens a stored 13–17 record', async () => {
    const later = monthAhead(40);
    const token = await guest(later);
    const res = await post(token, JSON.stringify({ minorUntil: monthAhead(3) }));
    expect(res.status).toBe(200);
    expect(new Date(String((await user(token)).minorUntil)).toISOString().slice(0, 10)).toBe(later);
  });

  it('a later month moves a stored record on', async () => {
    const token = await guest(monthAhead(3));
    const later = monthAhead(40);
    expect((await post(token, JSON.stringify({ minorUntil: later }))).status).toBe(200);
    expect(new Date(String((await user(token)).minorUntil)).toISOString().slice(0, 10)).toBe(later);
  });

  it('refuses what is not a 13–17 month, no session and other methods', async () => {
    const token = await guest();
    expect((await post(token, JSON.stringify({ minorUntil: null }))).status).toBe(400);
    expect((await post(token, JSON.stringify({ minorUntil: '2001-01-01' }))).status).toBe(400);
    expect((await post(token, JSON.stringify({ minorUntil: monthAhead(80) }))).status).toBe(400);
    expect((await post(token, JSON.stringify({ minorUntil: monthAhead(3), x: 1 }))).status).toBe(
      400,
    );
    expect((await post(token, '{')).status).toBe(400);
    expect((await post(null, JSON.stringify({ minorUntil: monthAhead(3) }))).status).toBe(401);
    const get = await fetch(`${HOST}${ME_MINOR_PATH}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(get.status).toBe(405);
    expect((await user(token)).minorUntil ?? null).toBeNull();
  });
});
