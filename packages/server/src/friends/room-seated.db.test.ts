/**
 * Clarity audit r3 M13 (spec §25 З183, D443): `GET /api/friends?room=` names the caller's friends already seated in
 * that waiting room, so «Покликати друга» does not offer them; a room the caller is not in names nobody.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { friendships, users } from '../db/schema.ts';
import { handleFriends } from './http.ts';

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
const rooms = new Map<string, Set<string>>();

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  server = createServer((req, res) => {
    void handleFriends(
      {
        auth,
        db: h.db,
        limits: null,
        rooms: {
          byId: (id) => {
            const members = rooms.get(id);
            return members === undefined
              ? null
              : { waitingRoom: { code: 'K7M2QX' }, holdsSeat: (u: string) => members.has(u) };
          },
        },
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
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: false,
  });
  return id;
}
async function befriend(a: string, b: string): Promise<void> {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  await h.db.insert(friendships).values({ userLo: lo, userHi: hi, since: new Date() });
}
const view = async (token: string, query = ''): Promise<Record<string, unknown>> =>
  (await (
    await fetch(`${base}/api/friends${query}`, { headers: { authorization: `Bearer ${token}` } })
  ).json()) as Record<string, unknown>;

describe('friends seated in the waiting room (D443)', () => {
  it('names the friends who sit in the room, not the others', async () => {
    const me = await user();
    const seatedFriend = await user();
    const otherFriend = await user();
    const stranger = await user();
    await befriend(me, seatedFriend);
    await befriend(me, otherFriend);
    const room = randomUUID();
    rooms.set(room, new Set([me, seatedFriend, stranger]));
    expect((await view(me, `?room=${room}`))['seated']).toEqual([seatedFriend]);
  });

  it('says nothing for a room the caller is not in, an unknown room or no room', async () => {
    const me = await user();
    const friend = await user();
    await befriend(me, friend);
    const room = randomUUID();
    rooms.set(room, new Set([friend]));
    expect(await view(me, `?room=${room}`)).not.toHaveProperty('seated');
    expect(await view(me, `?room=${randomUUID()}`)).not.toHaveProperty('seated');
    expect(await view(me)).not.toHaveProperty('seated');
  });
});
