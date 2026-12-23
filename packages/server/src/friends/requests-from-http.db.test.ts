/** D310 over HTTP: `requestsFrom` in the list, `PUT /api/friends/requests-from`, `POST /api/friends/code` (5 a day). */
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
import { CODE_CHANGES, handleFriends } from './http.ts';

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

async function user(minor = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    minorUntil: minor ? new Date('2031-01-01') : null,
  });
  return id;
}
const call = (token: string, method: string, path: string, body?: unknown) =>
  fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

it('the list says who may send; a 13–17 player starts at «played»; the choice is stored', async () => {
  const teen = await user(true);
  expect(
    ((await (await call(teen, 'GET', '/api/friends')).json()) as { requestsFrom: string })
      .requestsFrom,
  ).toBe('played');
  const put = await call(teen, 'PUT', '/api/friends/requests-from', { requestsFrom: 'off' });
  expect(put.status).toBe(200);
  expect(
    ((await (await call(teen, 'GET', '/api/friends')).json()) as { requestsFrom: string })
      .requestsFrom,
  ).toBe('off');
  expect(
    (await call(teen, 'PUT', '/api/friends/requests-from', { requestsFrom: 'x' })).status,
  ).toBe(400);
});

it(`a new code on request, ${CODE_CHANGES.max} a day`, async () => {
  const me = await user();
  const first = ((await (await call(me, 'GET', '/api/friends')).json()) as { code: string }).code;
  const seen = new Set([first]);
  for (let i = 0; i < CODE_CHANGES.max; i++) {
    const r = await call(me, 'POST', '/api/friends/code');
    expect(r.status).toBe(200);
    seen.add(((await r.json()) as { code: string }).code);
  }
  expect(seen.size).toBe(CODE_CHANGES.max + 1);
  expect((await call(me, 'POST', '/api/friends/code')).status).toBe(429);
});
