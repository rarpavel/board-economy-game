/**
 * Code security audit r4 L3 (spec §25 З379, D639): another site's form could sign out (and so clear the fallback
 * sign-in cookie): without a cookie in the request Better Auth checks no origin. A sign-out from an untrusted page is
 * refused; the game's own page and a client without an Origin (bearer) still sign out.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createGameServer } from '../server.ts';
import { AUTH_BASE_PATH, createAuth, userOfToken, type GameAuth } from './auth.ts';

const PORT = 29_000 + (process.pid % 1000);
const BASE = `http://127.0.0.1:${PORT}${AUTH_BASE_PATH}`;
const WEB_ORIGIN = 'https://play.example.test';

let auth: GameAuth;
let server: Server;
let ip = 0;
beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: WEB_ORIGIN,
  });
  server = createGameServer({ auth, webOrigin: WEB_ORIGIN });
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

async function guest(): Promise<string> {
  const res = await fetch(`${BASE}/sign-in/anonymous`, {
    method: 'POST',
    headers: { 'x-forwarded-for': `198.51.100.${++ip}` },
  });
  return ((await res.json()) as { token: string }).token;
}

function signOut(token: string, origin: string | null): Promise<Response> {
  return fetch(`${BASE}/sign-out`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...(origin === null ? {} : { origin }),
    },
    body: '{}',
  });
}

it('refuses a sign-out from another site; the session stays', async () => {
  const token = await guest();
  expect((await signOut(token, 'https://evil.example')).status).toBe(403);
  expect(await userOfToken(auth, token)).not.toBeNull();
  // A form post without a bearer token either.
  const form = await fetch(`${BASE}/sign-out`, {
    method: 'POST',
    headers: {
      origin: 'https://evil.example',
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: '',
  });
  expect(form.status).toBe(403);
});

it('the game page and a client without an Origin sign out', async () => {
  const a = await guest();
  expect((await signOut(a, WEB_ORIGIN)).status).toBe(200);
  expect(await userOfToken(auth, a)).toBeNull();
  const b = await guest();
  expect((await signOut(b, null)).status).toBe(200);
  expect(await userOfToken(auth, b)).toBeNull();
});
