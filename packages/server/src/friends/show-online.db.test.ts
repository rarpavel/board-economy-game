/**
 * #110 decision 6, spec 121 decision 5 on Postgres: Settings «Показувати, що я в мережі» reads and sets `show_online`;
 * a 13–17 player reads false whatever the column says and cannot turn it on (409 `minor`).
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { handleFriends, SHOW_ONLINE_PATH } from './http.ts';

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
  server = createServer((req, res) => {
    void handleFriends({ auth, db: h.db, limits: null, now: () => NOW }, req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(opts: { minorUntil?: Date; showOnline?: boolean } = {}): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    minorUntil: opts.minorUntil ?? null,
    ...(opts.showOnline === undefined ? {} : { showOnline: opts.showOnline }),
  });
  return id;
}
const call = (token: string, method: string, body?: unknown) =>
  fetch(`${base}${SHOW_ONLINE_PATH}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const shown = async (token: string): Promise<unknown> => await (await call(token, 'GET')).json();

describe('«Показувати, що я в мережі»', () => {
  it('an adult reads the column (on by default) and switches it', async () => {
    const me = await user();
    expect(await shown(me)).toEqual({ show: true });
    expect(await (await call(me, 'PUT', { show: false })).json()).toEqual({ show: false });
    expect(await shown(me)).toEqual({ show: false });
    expect((await call(me, 'PUT', { show: true })).status).toBe(200);
    expect(await shown(me)).toEqual({ show: true });
  });

  it('13–17: false whatever the column says, and it cannot be turned on', async () => {
    const minor = await user({ minorUntil: new Date('2029-01-01T00:00:00Z'), showOnline: true });
    expect(await shown(minor)).toEqual({ show: false });
    const res = await call(minor, 'PUT', { show: true });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'minor' });
  });

  it('no session: 401', async () => {
    expect((await fetch(`${base}${SHOW_ONLINE_PATH}`)).status).toBe(401);
  });
});
