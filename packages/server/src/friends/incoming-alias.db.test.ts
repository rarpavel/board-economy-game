/**
 * Spec §25 З810 (D1050) on Postgres: an open friend request from a 13–17 player names them by an alias, as every
 * other place a non-friend sees them does (D431); the friends list gives the real nick once the request is accepted.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aliasLocale, minorAlias } from '../accounts/minor-alias.ts';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matches, matchSeats, reports, users } from '../db/schema.ts';
import { blockedOf, codeOf, decide, friendsOf, incomingOf, sendRequest } from './friends.ts';
import { handleFriends } from './http.ts';

const DAY = 86_400_000;
const T0 = new Date('2027-04-04T10:00:00Z');
const at = (ms: number): Date => new Date(T0.getTime() + ms);
const NICK = 'Підліток';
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
    void handleFriends({ auth, db: h.db, limits: null, now: () => T0 }, req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(nick: string, minorUntil: Date | null = null, tag: number | null = 7) {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: nick,
    email: `${id}@example.invalid`,
    nick,
    tag,
    isAnonymous: false,
    minorUntil,
  });
  return id;
}
const teenager = (tag: number | null = 7) => user(NICK, at(365 * DAY), tag);

async function shared(a: string, b: string, when: Date, aliasScope: string | null = null) {
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: 'm',
    leaseUntil: when,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: 2,
    settings: {},
    createdAt: when,
    startedAt: when,
    finishedAt: when,
    aliasScope,
  });
  await h.db
    .insert(matchSeats)
    .values([a, b].map((userId, seat) => ({ matchId: id, seat, userId })));
  return id;
}
const aliasIn = (id: string, scope: string) => minorAlias(id, scope, aliasLocale(NICK));
const byCode = async (from: string, to: string) =>
  sendRequest(h.db, from, { source: 'code', code: (await codeOf(h.db, to)).code }, T0);
const call = (token: string, method: string, path: string, body?: object): Promise<Response> =>
  fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe('an open request from a 13–17 player (D1050)', () => {
  it('after a game names them as that match did, a rematch by the match it follows', async () => {
    const [me, teen] = [await user('Я'), await teenager()];
    const first = await shared(me, teen, at(-2 * DAY));
    const rematch = await shared(me, teen, at(-DAY), first);
    await sendRequest(h.db, teen, { source: 'after_game', toUserId: me, matchId: rematch }, T0);
    expect(await incomingOf(h.db, me, T0)).toMatchObject([aliasIn(teen, first)]);
  });

  it('by code names them as the latest match before it did, and a later match does not rename them', async () => {
    const [me, teen] = [await user('Я'), await teenager()];
    await shared(me, teen, at(-2 * DAY));
    const latest = await shared(me, teen, at(-DAY));
    await byCode(teen, me);
    await shared(me, teen, at(DAY));
    expect(await incomingOf(h.db, me, at(2 * DAY))).toMatchObject([aliasIn(teen, latest)]);
  });

  it('neither the friends list nor the inbox carries the real nick; accepting shows it', async () => {
    const [me, teen] = [await user('Я'), await teenager()];
    await byCode(teen, me);
    for (const path of ['/api/friends', '/api/inbox']) {
      const text = await (await call(me, 'GET', path)).text();
      expect(text).toContain(teen);
      expect(text).not.toContain(NICK);
    }
    const [r] = await incomingOf(h.db, me, T0);
    expect(await decide(h.db, me, r?.id ?? '', true, T0)).toBe(true);
    expect(await friendsOf(h.db, me, T0)).toMatchObject([{ nick: NICK, tag: 7 }]);
  });

  it('the sender can be reported and blocked from it, and keeps the same name in «Заблоковані»', async () => {
    for (const played of [true, false]) {
      const [me, teen] = [await user('Я'), await teenager()];
      if (played) await shared(me, teen, at(-DAY));
      await byCode(teen, me);
      // Played while the request was open: the list still shows the name the request had.
      await shared(me, teen, at(1));
      const [seen] = await incomingOf(h.db, me, T0);
      const report = { userId: seen?.fromUserId, kind: 'request' };
      expect((await call(me, 'POST', '/api/reports', report)).status).toBe(200);
      const [rep] = await h.db.select().from(reports).where(eq(reports.reporter, me));
      expect(rep).toMatchObject({ targetUser: teen, targetNick: NICK });
      const block = { userId: seen?.fromUserId };
      expect((await call(me, 'POST', '/api/blocks', block)).status).toBe(200);
      expect(await blockedOf(h.db, me, T0)).toMatchObject([{ nick: seen?.nick, tag: seen?.tag }]);
      expect(await incomingOf(h.db, me, T0)).toEqual([]);
    }
  });

  it('a player with no tag has none here either', async () => {
    const [me, teen] = [await user('Я'), await teenager(null)];
    await byCode(teen, me);
    expect((await incomingOf(h.db, me, T0))[0]?.tag).toBeNull();
  });
});

it('an adult and a former minor keep their nick and tag, and no age field leaves the server', async () => {
  const me = await user('Я');
  for (const until of [null, at(-DAY)]) await byCode(await user('Дорослий', until), me);
  const rows = await incomingOf(h.db, me, T0);
  expect(rows).toHaveLength(2);
  for (const r of rows) {
    expect(r).toMatchObject({ nick: 'Дорослий', tag: 7 });
    expect(Object.keys(r).sort()).toEqual([
      'createdAt',
      'fromUserId',
      'id',
      'nick',
      'source',
      'tag',
    ]);
  }
});
