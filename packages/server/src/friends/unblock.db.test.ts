/** Scenario audit r1 group 4 M6: «Розблокувати» lifts only the caller's own block; nothing else comes back. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { blockedEither, codeOf, sendRequest } from './friends.ts';
import { BLOCKS_PATH, handleFriends } from './http.ts';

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
const call = (method: 'POST' | 'DELETE', token: string, body: unknown) =>
  fetch(`${base}${BLOCKS_PATH}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

describe('unblock (M6)', () => {
  it('lifts my block, so a code request goes through again; a block from the other side stays', async () => {
    const me = await user();
    const other = await user();
    expect((await call('POST', me, { userId: other })).status).toBe(200);
    expect(await blockedEither(h.db, me, other)).toBe(true);
    expect((await call('DELETE', me, { userId: other })).status).toBe(200);
    expect(await blockedEither(h.db, me, other)).toBe(false);
    const code = (await codeOf(h.db, other)).code;
    expect(await sendRequest(h.db, me, { source: 'code', code }, NOW)).toEqual({ ok: 'sent' });

    // The other one's block on me is theirs: my DELETE answers the same and leaves it.
    expect((await call('POST', other, { userId: me })).status).toBe(200);
    expect((await call('DELETE', me, { userId: other })).status).toBe(200);
    expect(await blockedEither(h.db, me, other)).toBe(true);
  });

  it('refuses oneself and a malformed body', async () => {
    const me = await user();
    expect((await call('DELETE', me, { userId: me })).status).toBe(400);
    expect((await call('DELETE', me, { nope: 1 })).status).toBe(400);
  });
});
