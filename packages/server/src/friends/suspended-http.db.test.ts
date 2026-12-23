/** D313 over HTTP: a suspended account sends no friend requests; it still reads, accepts, blocks and reports. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { handleFriends } from './http.ts';
import { codeOf } from './friends.ts';

const NOW = new Date('2027-03-02T12:00:00Z');
let h: DbHandle;
let server: Server;
let base = '';
const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const token = headers.get('authorization')?.replace(/^Bearer /, '');
      if (token === undefined) return null;
      const [u] = await h.db.select().from(users).where(eq(users.id, token));
      return u === undefined ? null : { user: u };
    },
  },
} as unknown as GameAuth;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  const limits = new MemoryRateLimitStore();
  server = createServer((req, res) => {
    void handleFriends({ auth, db: h.db, limits, now: () => NOW }, req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(suspendedUntil: Date | null = null): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    suspendedUntil,
  });
  return id;
}
const call = (token: string, method: string, path: string, body?: unknown) =>
  fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

it('a suspended account gets 403 «suspended» on a request; after the suspension it is sent', async () => {
  const target = await user();
  const { code } = await codeOf(h.db, target);
  const suspended = await user(new Date(NOW.getTime() + 86_400_000));
  const r = await call(suspended, 'POST', '/api/friends/requests', { source: 'code', code });
  expect(r.status).toBe(403);
  expect(await r.json()).toEqual({ error: 'suspended' });
  expect((await call(suspended, 'GET', '/api/friends')).status).toBe(200);
  expect((await call(suspended, 'POST', '/api/blocks', { userId: target })).status).toBe(200);
  const ended = await user(new Date(NOW.getTime() - 1));
  expect(
    (await call(ended, 'POST', '/api/friends/requests', { source: 'code', code })).status,
  ).toBe(200);
});
