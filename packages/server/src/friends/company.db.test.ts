/**
 * Spec §25 З730 (D990) on Postgres: who «Зіграти ще раз разом» offers. Only friends of the latest finished match with
 * a friend; never a stranger, a blocked player, one waiting for deletion or one visibly in a match; none for 13–17;
 * and the open invite from one of that company.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { blocks, friendships, matchSeats, matches, users } from '../db/schema.ts';
import { COMPANY_MS, companyOf } from './company.ts';
import { block, removeFriend } from './friends.ts';
import { handleFriends } from './http.ts';

const NOW = new Date('2027-03-02T12:00:00Z');
const HOUR = 60 * 60_000;
let h: DbHandle;
let server: Server;
let base = '';
const rooms = new Map<string, { code: string; members: Set<string> }>();
const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const token = headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
      const [u] = await h.db.select().from(users).where(eq(users.id, token));
      return u === undefined ? null : { user: u };
    },
  },
} as unknown as GameAuth;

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
        rooms: {
          byId: (id) => {
            const r = rooms.get(id);
            return r === undefined
              ? null
              : { waitingRoom: { code: r.code }, holdsSeat: (u: string) => r.members.has(u) };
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

type UserRow = Partial<typeof users.$inferInsert>;
async function user(nick: string, more: UserRow = {}): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick, isAnonymous: false, ...more });
  return id;
}
async function befriend(a: string, b: string): Promise<void> {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  await h.db.insert(friendships).values({ userLo: lo, userHi: hi, since: NOW });
}
async function match(
  people: readonly (string | null)[],
  agoMs: number,
  status: 'finished' | 'playing' | 'abandoned' = 'finished',
): Promise<void> {
  const id = randomUUID();
  const at = new Date(NOW.getTime() - agoMs);
  await h.db.insert(matches).values({
    id,
    status,
    ownerMachine: 'm',
    leaseUntil: NOW,
    engineVersion: '1',
    serverBuild: 'b',
    protocolVersion: 8,
    seats: people.length,
    settings: {},
    startedAt: at,
    finishedAt: status === 'playing' ? null : at,
  });
  await h.db.insert(matchSeats).values(
    people.map((userId, seat) => ({
      matchId: id,
      seat,
      userId,
      botLevel: userId === null ? 'easy' : null,
    })),
  );
}
const company = (id: string, more: UserRow = {}) =>
  companyOf(h.db, { id, minorUntil: more.minorUntil ?? null }, NOW);
const call = async (token: string, method: string, path: string, body?: unknown) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as unknown };
};

describe('the company of the last match with friends (З730)', () => {
  it('names the friends of that match with its seats, never a stranger or a bot', async () => {
    const me = await user('Я');
    const olia = await user('Оля');
    const marko = await user('Марко');
    const stranger = await user('Чужий');
    const elsewhere = await user('Інший друг');
    for (const f of [olia, marko, elsewhere]) await befriend(me, f);
    await match([me, elsewhere], 5 * HOUR);
    await match([marko, me, stranger, olia, null], 2 * HOUR);
    // Later matches without a friend do not replace the company.
    await match([me, null, null], HOUR);
    await match([me, stranger], HOUR / 2);
    await match([me, elsewhere], HOUR / 4, 'abandoned');
    expect(await company(me)).toEqual({
      seats: 5,
      friends: [
        { userId: marko, nick: 'Марко' },
        { userId: olia, nick: 'Оля' },
      ],
    });
  });

  it('is empty without friends, without a shared match and after 30 days', async () => {
    const me = await user('Я');
    const friend = await user('Оля');
    await match([me, friend], HOUR);
    expect(await company(me)).toBeNull();
    const other = await user('Марко');
    await befriend(me, other);
    expect(await company(me)).toBeNull();
    await match([me, other], COMPANY_MS + 1);
    expect(await company(me)).toBeNull();
    await match([me, other], COMPANY_MS - HOUR);
    expect(await company(me)).not.toBeNull();
  });

  it('leaves out a removed friend, a block either way and an account being deleted', async () => {
    const me = await user('Я');
    const removed = await user('Колишній');
    const blockedByMe = await user('А');
    const blockedMe = await user('Б');
    const leaving = await user('В', { deletionAt: new Date(NOW.getTime() + HOUR) });
    const friend = await user('Оля');
    const seated = [removed, blockedByMe, blockedMe, leaving, friend];
    for (const f of seated) await befriend(me, f);
    await match([me, ...seated], HOUR);
    await removeFriend(h.db, me, removed, NOW);
    await block(h.db, me, blockedByMe, NOW);
    // A block row beside a friendship (it never happens by the API) still counts.
    await h.db.insert(blocks).values({ blocker: blockedMe, blocked: me, createdAt: NOW });
    expect((await company(me))?.friends.map((f) => f.userId)).toEqual([friend]);
  });

  it('leaves out a friend seen in a match; one who hides the status is offered and nothing tells why', async () => {
    const me = await user('Я');
    const busy = await user('Зайнятий');
    const hidden = await user('Тихий', { showOnline: false });
    for (const f of [busy, hidden]) await befriend(me, f);
    await match([me, busy, hidden], HOUR);
    await match([busy, null], 1000, 'playing');
    await match([hidden, null], 1000, 'playing');
    expect((await company(me))?.friends).toEqual([{ userId: hidden, nick: 'Тихий' }]);
  });

  it('a 13–17 player gets no such row', async () => {
    const minorUntil = new Date('2029-04-01');
    const me = await user('Я', { minorUntil });
    const friend = await user('Оля');
    await befriend(me, friend);
    await match([me, friend], HOUR);
    expect(await company(me, { minorUntil })).toBeNull();
    expect((await call(me, 'GET', '/api/friends/company')).body).toEqual({
      company: null,
      invite: null,
    });
    // Their friend still sees them, as «Друзі» shows them.
    expect((await company(friend))?.friends).toEqual([{ userId: me, nick: 'Я' }]);
  });

  it('answers with the open invite of one of the company, not of another friend', async () => {
    const me = await user('Я');
    const olia = await user('Оля');
    const other = await user('Інший');
    for (const f of [olia, other]) await befriend(me, f);
    await match([me, olia], HOUR);
    const room = (host: string, code: string): string => {
      const id = randomUUID();
      rooms.set(id, { code, members: new Set([host]) });
      return id;
    };
    const get = async () =>
      (await call(me, 'GET', '/api/friends/company')).body as { invite: string | null };
    await call(other, 'POST', `/api/friends/${me}/invite`, { roomId: room(other, 'AAAAAA') });
    expect(await get()).toEqual({
      company: { seats: 2, friends: [{ userId: olia, nick: 'Оля' }] },
      invite: null,
    });
    const sent = await call(olia, 'POST', `/api/friends/${me}/invite`, {
      roomId: room(olia, 'K7M2QX'),
    });
    const { invite } = await get();
    expect(invite).toBe((sent.body as { id: string }).id);
    expect((await call(me, 'POST', `/api/inbox/invites/${invite}/accept`)).body).toEqual({
      code: 'K7M2QX',
    });
  });
});
