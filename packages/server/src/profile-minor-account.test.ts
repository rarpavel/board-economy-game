/** Spec §25 D631: POST /api/me/minor never changes an account with a login (in-memory auth). */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from './auth/auth.ts';
import { ME_MINOR_PATH } from './profile.ts';
import { createGameServer } from './server.ts';

const PORT = 24_000 + (process.pid % 1000);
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

it('an account with a login answers 403 account and keeps its age record', async () => {
  const signIn = await fetch(`${HOST}${AUTH_BASE_PATH}/sign-in/anonymous`, { method: 'POST' });
  const { token, user } = (await signIn.json()) as { token: string; user: { id: string } };
  const ctx = await auth.$context;
  await ctx.internalAdapter.updateUser(user.id, { isAnonymous: false });
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear() + 2, now.getUTCMonth(), 1));
  const res = await fetch(`${HOST}${ME_MINOR_PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ minorUntil: d.toISOString().slice(0, 10) }),
  });
  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({ error: 'account' });
  const session = await fetch(`${HOST}${AUTH_BASE_PATH}/get-session`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const after = (await session.json()) as { user: { minorUntil?: string | null } };
  expect(after.user.minorUntil ?? null).toBeNull();
});
