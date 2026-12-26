/**
 * Scenario audit r2 group 4 H-1: `GET /api/friends/code/{code}` names who a shared `/f/` link adds, within the privacy
 * rules: no nick for a 13–17 owner or one who takes no requests from anyone; a block reads as an unknown code.
 */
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
import { block, codeOf } from './friends.ts';
import { CODE_LOOKUPS, handleFriends } from './http.ts';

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

async function user(
  opts: { minor?: boolean; requestsFrom?: 'all' | 'played' | 'off' } = {},
): Promise<{ id: string; nick: string; code: string; tag: number }> {
  const id = randomUUID();
  const nick = `p${id.slice(0, 4)}`;
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick,
    minorUntil: opts.minor === true ? new Date('2031-01-01') : null,
    ...(opts.requestsFrom === undefined ? {} : { friendRequestsFrom: opts.requestsFrom }),
  });
  const { code, tag } = await codeOf(h.db, id);
  return { id, nick, code, tag };
}
const get = (token: string, code: string) =>
  fetch(`${base}/api/friends/code/${code}`, { headers: { authorization: `Bearer ${token}` } });

it('names an adult owner who takes requests from anyone, in any letter case', async () => {
  const [me, marta] = [await user(), await user()];
  const r = await get(me.id, marta.code.toLowerCase());
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ own: false, nick: marta.nick, tag: marta.tag });
});

it('says it is the caller’s own code', async () => {
  const me = await user();
  expect(await (await get(me.id, me.code)).json()).toEqual({ own: true });
});

it('keeps the nick of a 13–17 owner and of one who limits requests', async () => {
  const me = await user();
  for (const owner of [
    await user({ minor: true }),
    await user({ minor: true, requestsFrom: 'all' }),
    await user({ requestsFrom: 'played' }),
    await user({ requestsFrom: 'off' }),
  ]) {
    expect(await (await get(me.id, owner.code)).json()).toEqual({
      own: false,
      nick: null,
      tag: null,
    });
  }
});

it('answers a block either way and an unknown code alike: 404', async () => {
  const [me, a, b] = [await user(), await user(), await user()];
  await block(h.db, a.id, me.id, NOW);
  await block(h.db, me.id, b.id, NOW);
  expect((await get(me.id, a.code)).status).toBe(404);
  expect((await get(me.id, b.code)).status).toBe(404);
  expect((await get(me.id, 'ZZZZZZZZ')).status).toBe(404);
});

it(`shares the ${CODE_LOOKUPS.max} a minute of code requests`, async () => {
  const [me, other] = [await user(), await user()];
  for (let i = 0; i < CODE_LOOKUPS.max; i++)
    expect((await get(me.id, other.code)).status).toBe(200);
  expect((await get(me.id, other.code)).status).toBe(429);
});
