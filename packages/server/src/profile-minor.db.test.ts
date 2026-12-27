/** Spec §25 З370 on Postgres: POST /api/me/minor writes the later month and hides the online status. */
import { eq } from 'drizzle-orm';
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from './auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { users } from './db/schema.ts';
import { ME_MINOR_PATH } from './profile.ts';
import { createGameServer } from './server.ts';

const PORT = 26_000 + (process.pid % 1000);
const HOST = `http://127.0.0.1:${PORT}`;

let db: DbHandle;
let auth: GameAuth;
let server: Server;

beforeAll(async () => {
  db = connect(databaseUrl());
  await migrateDb(db.db);
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: db.db,
    webOrigin: null,
    rateLimit: false,
  });
  server = createGameServer({ auth, db: db.db });
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
  await db.close();
});

it('an adult guest answering 13–17 is stored as 13–17 with the online status off', async () => {
  const signIn = await fetch(`${HOST}${AUTH_BASE_PATH}/sign-in/anonymous`, { method: 'POST' });
  const { token, user } = (await signIn.json()) as { token: string; user: { id: string } };
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear() + 2, now.getUTCMonth(), 1));
  const until = d.toISOString().slice(0, 10);
  const res = await fetch(`${HOST}${ME_MINOR_PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ minorUntil: until }),
  });
  expect(res.status).toBe(200);
  const [row] = await db.db
    .select({ minorUntil: users.minorUntil, showOnline: users.showOnline })
    .from(users)
    .where(eq(users.id, user.id));
  expect(row?.minorUntil?.toISOString().slice(0, 10)).toBe(until);
  expect(row?.showOnline).toBe(false);
  // An earlier month afterwards (another tab at once) keeps the later one.
  const d2 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 1));
  await fetch(`${HOST}${ME_MINOR_PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ minorUntil: d2.toISOString().slice(0, 10) }),
  });
  const [after] = await db.db
    .select({ minorUntil: users.minorUntil })
    .from(users)
    .where(eq(users.id, user.id));
  expect(after?.minorUntil?.toISOString().slice(0, 10)).toBe(until);
});
