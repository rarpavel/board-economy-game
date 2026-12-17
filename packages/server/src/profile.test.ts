/** #97 decision 4: GET/PUT /api/profile/bot-level with the guest's bearer token (in-memory auth). */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from './auth/auth.ts';
import { botLevelView, PROFILE_BOT_LEVEL_PATH } from './profile.ts';
import { createGameServer } from './server.ts';

const PORT = 31_000 + (process.pid % 1000);
const HOST = `http://127.0.0.1:${PORT}`;
const URL_ = `${HOST}${PROFILE_BOT_LEVEL_PATH}`;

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

async function guest(): Promise<string> {
  const res = await fetch(`${HOST}${AUTH_BASE_PATH}/sign-in/anonymous`, { method: 'POST' });
  return ((await res.json()) as { token: string }).token;
}

const put = (token: string, body: string): Promise<Response> =>
  fetch(URL_, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body,
  });

describe('profile bot level (#97)', () => {
  it('a new guest starts at easy, auto', async () => {
    const res = await fetch(URL_, { headers: { authorization: `Bearer ${await guest()}` } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ level: 'easy', lock: null, effective: 'easy' });
  });

  it('locks and unlocks the level', async () => {
    const t = await guest();
    const locked = await put(t, JSON.stringify({ lock: 'medium' }));
    expect(locked.status).toBe(200);
    expect(await locked.json()).toEqual({ level: 'easy', lock: 'medium', effective: 'medium' });
    const got = await fetch(URL_, { headers: { authorization: `Bearer ${t}` } });
    expect(await got.json()).toEqual({ level: 'easy', lock: 'medium', effective: 'medium' });
    const auto = await put(t, JSON.stringify({ lock: null }));
    expect(await auto.json()).toEqual({ level: 'easy', lock: null, effective: 'easy' });
  });

  it('rejects no session, bad bodies and other methods', async () => {
    expect((await fetch(URL_)).status).toBe(401);
    const t = await guest();
    for (const body of ['{"lock":"hard"}', '{}', '{"lock":null,"level":"medium"}', 'nope'])
      expect((await put(t, body)).status).toBe(400);
    expect((await put(t, JSON.stringify({ lock: 'x'.repeat(400) }))).status).toBe(413);
    expect(
      (await fetch(URL_, { method: 'DELETE', headers: { authorization: `Bearer ${t}` } })).status,
    ).toBe(405);
  });

  it('a stored value outside the levels reads as the start of the ladder', () => {
    expect(botLevelView({ botLevel: 'hard', botLevelLock: 7 })).toEqual({
      level: 'easy',
      lock: null,
      effective: 'easy',
    });
  });
});
