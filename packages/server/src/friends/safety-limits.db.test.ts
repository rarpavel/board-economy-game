/** Reports and blocks on Postgres: a per-user limit, and a repeated report of a kind on a player is stored once. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { reports, users } from '../db/schema.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { BLOCKS_PATH, handleFriends, REPORTS_PATH, SAFETY_ACTIONS } from './http.ts';

const NOW = new Date('2027-03-02T12:00:00Z');
let h: DbHandle;
let server: Server;
let base = '';
const limits = new MemoryRateLimitStore();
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

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
  });
  return id;
}
const post = (token: string, path: string, body: unknown) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

describe('reports and blocks', () => {
  it('a repeated report of the same kind on the same player is accepted and stored once', async () => {
    const me = await user();
    const other = await user();
    for (let i = 0; i < 3; i++)
      expect((await post(me, REPORTS_PATH, { userId: other, kind: 'nick' })).status).toBe(200);
    const stored = await h.db.select().from(reports).where(eq(reports.targetUser, other));
    expect(stored).toHaveLength(1);
    // A new nick, or the first report closed by moderation: stored again.
    await h.db.update(users).set({ nick: 'renamed' }).where(eq(users.id, other));
    expect((await post(me, REPORTS_PATH, { userId: other, kind: 'nick' })).status).toBe(200);
    await h.db.update(reports).set({ status: 'actioned' }).where(eq(reports.targetUser, other));
    expect((await post(me, REPORTS_PATH, { userId: other, kind: 'nick' })).status).toBe(200);
    expect(await h.db.select().from(reports).where(eq(reports.targetUser, other))).toHaveLength(3);
  });

  it(`${SAFETY_ACTIONS.max} reports and blocks per hour per user, then 429; another user is not affected`, async () => {
    const me = await user();
    for (let i = 0; i < SAFETY_ACTIONS.max; i++) {
      const target = await user();
      const path = i % 2 === 0 ? REPORTS_PATH : BLOCKS_PATH;
      const body = path === REPORTS_PATH ? { userId: target, kind: 'nick' } : { userId: target };
      expect((await post(me, path, body)).status).toBe(200);
    }
    const target = await user();
    expect((await post(me, REPORTS_PATH, { userId: target, kind: 'nick' })).status).toBe(429);
    expect((await post(me, BLOCKS_PATH, { userId: target })).status).toBe(429);
    expect((await post(await user(), BLOCKS_PATH, { userId: target })).status).toBe(200);
  });
});
