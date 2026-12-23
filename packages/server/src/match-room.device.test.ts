/** #111 decision 5: a signed-in socket carries its device hash (user agent + trusted client IP) from onAuth. */
import type { Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { deviceHash, deviceKey } from './device.ts';
import { MatchRoom } from './match-room.ts';
import { CLIENT_IP_HEADER } from './rate-limit.ts';
import { createGameServer } from './server.ts';

const PORT = 21_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const SECRET = 'test-secret-0123456789-abcdefghijklmnop';
const UA = 'Mozilla/5.0 (Android 14; Mobile)';

let server: Server;
let auth: GameAuth;

beforeAll(async () => {
  auth = createAuth({ secret: SECRET, db: null, webOrigin: null });
  MatchRoom.auth = auth;
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.deviceKey = null;
  await server.gracefullyShutdown(false);
});

async function guest(): Promise<string> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  return ((await res.json()) as { token: string }).token;
}

const headers = (ua: string, ip: string): { headers: Headers } => ({
  headers: new Headers({ 'user-agent': ua, [CLIENT_IP_HEADER]: ip }),
});

describe('onAuth device hash', () => {
  it('keyed hash of the user agent and the trusted client IP; none without a key or from loopback', async () => {
    const token = await guest();
    MatchRoom.deviceKey = null;
    expect(await MatchRoom.onAuth(token, {}, headers(UA, '203.0.113.9'))).toMatchObject({
      deviceHash: null,
    });
    MatchRoom.deviceKey = deviceKey(SECRET);
    expect(await MatchRoom.onAuth(token, {}, headers(UA, '203.0.113.9'))).toMatchObject({
      deviceHash: deviceHash(deviceKey(SECRET), UA, '203.0.113.9'),
    });
    expect(await MatchRoom.onAuth(token, {}, headers(UA, '127.0.0.1'))).toMatchObject({
      deviceHash: null,
    });
  });
});
