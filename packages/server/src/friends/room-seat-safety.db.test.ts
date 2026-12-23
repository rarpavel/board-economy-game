/**
 * Safety audit r1 H3 (D314) over HTTP: a member of a waiting room blocks or reports another member by seat (the room
 * shows seats, not ids); someone outside the room learns nothing.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { blocks, reports, users } from '../db/schema.ts';
import { handleFriends } from './http.ts';

const NOW = new Date('2027-04-03T10:00:00Z');
let h: DbHandle;
let server: Server;
let base = '';
const seats: string[] = [];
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
const room = {
  waitingRoom: { code: 'QWER34' },
  holdsSeat: (id: string) => seats.includes(id),
  userOfSlot: (slot: number) => seats[slot] ?? null,
};

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  server = createServer((req, res) => {
    void handleFriends(
      {
        auth,
        db: h.db,
        limits: null,
        now: () => NOW,
        rooms: { byId: (id) => (id === 'room1' ? room : null) },
      },
      req,
      res,
    );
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
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: `p${id.slice(0, 4)}` });
  return id;
}
const post = (token: string, path: string, body: unknown) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

it('a member blocks and reports another member by seat; an outsider and an empty seat get 404', async () => {
  const [host, guest, outsider] = [await user(), await user(), await user()];
  seats.splice(0, seats.length, host, guest);
  expect(
    (await post(guest, '/api/reports', { roomId: 'room1', slot: 0, kind: 'nick' })).status,
  ).toBe(200);
  expect((await post(guest, '/api/blocks', { roomId: 'room1', slot: 0 })).status).toBe(200);
  const reported = await h.db
    .select()
    .from(reports)
    .where(and(eq(reports.reporter, guest), eq(reports.targetUser, host)));
  expect(reported).toHaveLength(1);
  expect(
    await h.db
      .select()
      .from(blocks)
      .where(and(eq(blocks.blocker, guest), eq(blocks.blocked, host))),
  ).toHaveLength(1);

  expect(
    (await post(outsider, '/api/reports', { roomId: 'room1', slot: 0, kind: 'nick' })).status,
  ).toBe(404);
  expect((await post(outsider, '/api/blocks', { roomId: 'room1', slot: 1 })).status).toBe(404);
  expect((await post(guest, '/api/blocks', { roomId: 'room1', slot: 5 })).status).toBe(404);
  expect((await post(guest, '/api/blocks', { roomId: 'room1', slot: 1 })).status).toBe(400);
  expect((await post(guest, '/api/blocks', { roomId: 'nope', slot: 0 })).status).toBe(404);
});
