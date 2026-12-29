/**
 * З870: what one visit of the hub costs the database. The friends list, the inbox and the items keep to a small number
 * of queries, write nothing when nothing changed, and find a player's rows by an index, not by reading every row.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { entitlements, userProgress, users } from '../db/schema.ts';
import { catalogueOf, SHOP_ITEMS } from '../shop/catalogue.ts';
import { handleShop } from '../shop/http.ts';
import { touch } from './friends.ts';
import { handleFriends } from './http.ts';

const T0 = new Date('2027-03-02T12:00:00Z');
let now = T0;
let h: DbHandle;
let server: Server;
let base = '';
let me = '';
const texts: string[] = [];

const auth = {
  api: { getSession: () => Promise.resolve({ user: { id: me } }) },
} as unknown as GameAuth;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  server = createServer((req, res) => {
    if (req.url?.startsWith('/api/items') === true)
      void handleShop(
        {
          auth,
          db: h.db,
          catalogue: catalogueOf(SHOP_ITEMS),
          shopEnabled: false,
          providers: [],
          now: () => now,
        },
        req,
        res,
      );
    else void handleFriends({ auth, db: h.db, limits: null, now: () => now }, req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const query = pg.Client.prototype.query as (...args: unknown[]) => unknown;
  vi.spyOn(pg.Client.prototype, 'query').mockImplementation(function (
    this: pg.Client,
    ...args: unknown[]
  ) {
    const q = args[0] as string | { text: string };
    texts.push(typeof q === 'string' ? q : q.text);
    return query.apply(this, args);
  } as never);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await new Promise((r) => server.close(r));
  await h.close();
});
beforeEach(async () => {
  now = T0;
  me = randomUUID();
  await h.db.insert(users).values({
    id: me,
    name: 'p',
    email: `${me}@example.invalid`,
    nick: `p${me.slice(0, 4)}`,
  });
});

async function get(path: string): Promise<{ body: Record<string, unknown>; queries: string[] }> {
  texts.length = 0;
  const res = await fetch(`${base}${path}`);
  expect(res.status).toBe(200);
  return { body: (await res.json()) as Record<string, unknown>, queries: [...texts] };
}
const writes = (queries: readonly string[]) => queries.filter((q) => /^(insert|update)/i.test(q));

it('the friends list and the inbox: few queries, and no write within a minute of the last one', async () => {
  const first = await get('/api/friends');
  expect(first.body['code']).toMatch(/^\w{6}$/);
  const again = await get('/api/friends');
  expect(again.body).toEqual(first.body);
  expect(again.queries.length).toBeLessThanOrEqual(4);
  expect(writes(again.queries)).toEqual([]);
  const inbox = await get('/api/inbox');
  expect(inbox.queries.length).toBeLessThanOrEqual(2);
  now = new Date(T0.getTime() + 60_001);
  expect(writes((await get('/api/inbox')).queries)).toHaveLength(1);
});

it('a time another process wrote is not taken for this one’s: the next write is not late', async () => {
  const seen = async () =>
    (await h.db.select({ at: users.lastSeenAt }).from(users).where(eq(users.id, me)))[0]?.at;
  const other = new Date(T0.getTime() - 59_000);
  await h.db.update(users).set({ lastSeenAt: other }).where(eq(users.id, me));
  await touch(h.db, me, T0);
  expect(await seen()).toEqual(other);
  const later = new Date(T0.getTime() + 2_000);
  await touch(h.db, me, later);
  expect(await seen()).toEqual(later);
});

it('the items: a missing level reward is granted once, then the visits only read', async () => {
  await h.db.insert(userProgress).values({ userId: me, xpTotal: 2000, level: 8 });
  const healed = await get('/api/items');
  expect(writes(healed.queries)).toHaveLength(1);
  expect((healed.body['owned'] as string[]).length).toBeGreaterThan(0);
  const again = await get('/api/items');
  expect(again.body).toEqual(healed.body);
  expect(writes(again.queries)).toEqual([]);
  expect(again.queries.length).toBeLessThanOrEqual(3);
  await h.db.insert(entitlements).values({
    userId: me,
    itemId: 'skin.gone',
    source: 'purchase',
    platform: 'web',
    transactionId: randomUUID(),
    status: 'revoked',
    revokedAt: T0,
  });
  expect((await get('/api/items')).body['refunded']).toEqual(['skin.gone']);
});

it('a player’s seats and items are found by an index', async () => {
  const plan = async (query: ReturnType<typeof sql>): Promise<string> =>
    h.db.transaction(async (tx) => {
      // The test tables are small: without this Postgres reads them whole anyway.
      await tx.execute(sql`set local enable_seqscan = off`);
      return JSON.stringify((await tx.execute(sql`explain ${query}`)).rows);
    });
  expect(await plan(sql`select match_id from match_seats where user_id = 'x'`)).toContain(
    'match_seats_user',
  );
  expect(await plan(sql`select item_id from entitlements where user_id = 'x'`)).toContain(
    'entitlements_user',
  );
});
