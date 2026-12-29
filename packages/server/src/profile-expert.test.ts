/** Spec §25 З900 (D1160): the expert level in GET/PUT /api/profile/bot-level, readable by an older client. */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from './auth/auth.ts';
import { botLevelAnswer, PROFILE_BOT_LEVEL_PATH } from './profile.ts';
import { createGameServer } from './server.ts';

const PORT = 14_000 + (process.pid % 1000);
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

describe('the expert level', () => {
  it('locks; the known fields say medium for an older client, `full` has the real values', async () => {
    const t = await guest();
    const locked = await put(t, JSON.stringify({ lock: 'expert' }));
    expect(locked.status).toBe(200);
    const body = {
      level: 'easy',
      lock: 'medium',
      effective: 'medium',
      full: { level: 'easy', lock: 'expert', effective: 'expert' },
    };
    expect(await locked.json()).toEqual(body);
    const got = await fetch(URL_, { headers: { authorization: `Bearer ${t}` } });
    expect(await got.json()).toEqual(body);
    // Room code reads the same user without the clamp.
    const me = await put(t, JSON.stringify({ lock: null }));
    expect(await me.json()).toEqual({ level: 'easy', lock: null, effective: 'easy' });
  });

  it('an earned expert level with a lower lock still names it in `full`', () => {
    expect(botLevelAnswer({ level: 'expert', lock: 'easy', effective: 'easy' })).toEqual({
      level: 'medium',
      lock: 'easy',
      effective: 'easy',
      full: { level: 'expert', lock: 'easy', effective: 'easy' },
    });
  });
});
