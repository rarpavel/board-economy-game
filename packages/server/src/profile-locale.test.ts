/** #118 decision 5: GET/PUT /api/profile/locale with the guest's bearer token (in-memory auth). */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from './auth/auth.ts';
import { localeOf, PROFILE_LOCALE_PATH } from './profile.ts';
import { createGameServer } from './server.ts';

const PORT = 43_000 + (process.pid % 1000);
const HOST = `http://127.0.0.1:${PORT}`;
const URL_ = `${HOST}${PROFILE_LOCALE_PATH}`;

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

const call = (token: string | null, method: string, body?: string): Promise<Response> =>
  fetch(URL_, {
    method,
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body }),
  });

describe('account locale (#118)', () => {
  it('starts unset, is set and read back, persists in the session user', async () => {
    const token = await guest();
    expect(await (await call(token, 'GET')).json()).toEqual({ locale: null });
    const put = await call(token, 'PUT', JSON.stringify({ locale: 'en' }));
    expect(put.status).toBe(200);
    expect(await put.json()).toEqual({ locale: 'en' });
    expect(await (await call(token, 'GET')).json()).toEqual({ locale: 'en' });
    expect(await (await call(token, 'PUT', JSON.stringify({ locale: 'uk' }))).json()).toEqual({
      locale: 'uk',
    });
  });

  it('only uk or en; a bad body is 400; no session 401; other methods 405', async () => {
    const token = await guest();
    for (const body of ['{"locale":"de"}', '{"locale":"en","x":1}', 'nope', '{}'])
      expect((await call(token, 'PUT', body)).status, body).toBe(400);
    expect((await call(null, 'GET')).status).toBe(401);
    expect((await call(token, 'POST', '{"locale":"en"}')).status).toBe(405);
  });

  it('localeOf reads only the two languages', () => {
    expect(localeOf({ locale: 'en' })).toBe('en');
    expect(localeOf({ locale: 'de' })).toBeNull();
    expect(localeOf({})).toBeNull();
  });
});
