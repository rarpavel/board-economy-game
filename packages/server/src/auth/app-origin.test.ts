/** ADR 0011: the iPhone app's page (`capacitor://localhost`) may call the API beside the site; no other page may. */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createGameServer } from '../server.ts';
import { APP_ORIGIN, AUTH_BASE_PATH, createAuth, userOfToken, type GameAuth } from './auth.ts';

const PORT = 28_000 + (process.pid % 1000);
const BASE = `http://127.0.0.1:${PORT}${AUTH_BASE_PATH}`;
const WEB_ORIGIN = 'https://play.example.test';

let auth: GameAuth;
let server: Server;
beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: WEB_ORIGIN,
    appOrigin: APP_ORIGIN,
  });
  server = createGameServer({ auth, webOrigin: WEB_ORIGIN });
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

it('answers the app and the site, each with its own origin', async () => {
  for (const [origin, allowed] of [
    [APP_ORIGIN, APP_ORIGIN],
    [WEB_ORIGIN, WEB_ORIGIN],
    ['capacitor://evil', WEB_ORIGIN],
    ['https://localhost', WEB_ORIGIN],
  ] as const) {
    const pre = await fetch(`${BASE}/sign-in/anonymous`, {
      method: 'OPTIONS',
      headers: {
        origin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization',
      },
    });
    expect(pre.headers.get('access-control-allow-origin')).toBe(allowed);
    const room = await fetch(`http://127.0.0.1:${PORT}/matchmake/join/match`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: '{}',
    });
    expect(room.headers.get('access-control-allow-origin')).toBe(allowed);
  }
});

it('signs a guest of the app in and out', async () => {
  const signIn = await fetch(`${BASE}/sign-in/anonymous`, {
    method: 'POST',
    headers: { origin: APP_ORIGIN },
  });
  expect(signIn.status).toBe(200);
  const { token } = (await signIn.json()) as { token: string };
  expect(await userOfToken(auth, token)).not.toBeNull();
  const signOut = await fetch(`${BASE}/sign-out`, {
    method: 'POST',
    headers: {
      origin: APP_ORIGIN,
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: '{}',
  });
  expect(signOut.status).toBe(200);
  expect(await userOfToken(auth, token)).toBeNull();
});
