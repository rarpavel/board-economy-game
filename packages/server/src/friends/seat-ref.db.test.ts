/**
 * З511 (D771): other players are named by the match and the seat, never by their permanent id, so two aliases of one
 * 13–17 player cannot be tied together; the friend request, block, unblock and report take that name.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import {
  blocks,
  friendRequests,
  friendships,
  matches,
  matchSeats,
  reports,
  users,
} from '../db/schema.ts';
import { handleFriends } from './http.ts';

let h: DbHandle;
const live = new Map<string, { seat: number; userId: string }[]>();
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
    void handleFriends(
      {
        auth,
        db: h.db,
        limits: null,
        rooms: {
          byId: (id) => {
            const seats = live.get(id);
            return seats === undefined
              ? null
              : { waitingRoom: null, holdsSeat: () => true, seatedUsers: () => seats };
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

async function match(ids: readonly string[], finished: boolean): Promise<string> {
  const id = randomUUID();
  const at = new Date();
  await h.db.insert(matches).values({
    id,
    status: finished ? 'finished' : 'playing',
    ownerMachine: 'm',
    leaseUntil: at,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: ids.length,
    settings: {},
    startedAt: at,
    finishedAt: finished ? at : null,
  });
  await h.db.insert(matchSeats).values(ids.map((userId, seat) => ({ matchId: id, seat, userId })));
  return id;
}
const call = (token: string, method: string, path: string, body?: object): Promise<Response> =>
  fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe('seat references (D771)', () => {
  it('«Нещодавні гравці» gives no permanent id, for an adult and for 13–17 alike', async () => {
    const [me, adult, teen] = [await user(), await user(), await user()];
    const until = new Date(Date.now() + 700 * 24 * 60 * 60_000);
    await h.db.update(users).set({ minorUntil: until }).where(eq(users.id, teen));
    const m = await match([me, adult, teen], true);
    const text = await (await call(me, 'GET', '/api/friends/recent')).text();
    expect(text).not.toContain(adult);
    expect(text).not.toContain(teen);
    const { players } = JSON.parse(text) as { players: { userId: string }[] };
    expect(players.map((p) => p.userId).sort()).toEqual([`seat:${m}:1`, `seat:${m}:2`]);
  });

  it('a request, a report, a block and an unblock work by the reference', async () => {
    const [me, other] = [await user(), await user()];
    const m = await match([me, other], false);
    const ref = `seat:${m}:1`;
    const asked = await call(me, 'POST', '/api/friends/requests', {
      source: 'after_game',
      toUserId: ref,
      matchId: m,
    });
    expect(await asked.json()).toEqual({ ok: 'sent' });
    const [r] = await h.db.select().from(friendRequests).where(eq(friendRequests.fromUser, me));
    expect(r?.toUser).toBe(other);
    const report = { userId: ref, kind: 'nick', matchId: m };
    expect((await call(me, 'POST', '/api/reports', report)).status).toBe(200);
    const [rep] = await h.db.select().from(reports).where(eq(reports.reporter, me));
    expect(rep?.targetUser).toBe(other);
    const blocked = () => h.db.select().from(blocks).where(eq(blocks.blocker, me));
    expect((await call(me, 'POST', '/api/blocks', { userId: ref })).status).toBe(200);
    expect((await blocked()).map((b) => b.blocked)).toEqual([other]);
    expect((await call(me, 'DELETE', '/api/blocks', { userId: ref })).status).toBe(200);
    expect(await blocked()).toEqual([]);
  });

  it('someone who did not sit in the match gets nothing from its references', async () => {
    const [a, b, outsider] = [await user(), await user(), await user()];
    const m = await match([a, b], false);
    for (const ref of [`seat:${m}:1`, `seat:${randomUUID()}:0`, 'seat:x:1', `seat:${m}:7`]) {
      expect((await call(outsider, 'POST', '/api/blocks', { userId: ref })).status).toBe(404);
      const report = { userId: ref, kind: 'nick' };
      expect((await call(outsider, 'POST', '/api/reports', report)).status).toBe(404);
      const asked = { source: 'after_game', toUserId: ref, matchId: m };
      const res = await call(outsider, 'POST', '/api/friends/requests', asked);
      expect([res.status, await res.json()]).toEqual([409, { refused: 'notShared' }]);
    }
    const own = { userId: `seat:${m}:0` };
    expect((await call(a, 'POST', '/api/blocks', own)).status).toBe(400);
  });

  it('a request naming the seat of one match and the id of another does not tell the same person sat in both', async () => {
    const [me, other] = [await user(), await user()];
    const [first, second] = [await match([me, other], true), await match([me, other], true)];
    const ask = { source: 'after_game', toUserId: `seat:${first}:1`, matchId: second };
    const res = await call(me, 'POST', '/api/friends/requests', ask);
    expect([res.status, await res.json()]).toEqual([409, { refused: 'notShared' }]);
  });

  it('a match that just started answers from its room, before its seat rows are written', async () => {
    const [me, other, outsider] = [await user(), await user(), await user()];
    const m = randomUUID();
    live.set(m, [
      { seat: 0, userId: other },
      { seat: 1, userId: me },
    ]);
    const body = { userId: `seat:${m}:0` };
    expect((await call(outsider, 'POST', '/api/blocks', body)).status).toBe(404);
    expect((await call(me, 'POST', '/api/blocks', body)).status).toBe(200);
    const view = (await (await call(me, 'GET', `/api/friends?match=${m}`)).json()) as object;
    expect(view).toMatchObject({ refs: [{ userId: other, ref: `seat:${m}:0` }] });
  });

  it('`?match=` ties a reference only to people the caller already knows', async () => {
    const [me, friend, sender, enemy, stranger] = [
      await user(),
      await user(),
      await user(),
      await user(),
      await user(),
    ];
    const m = await match([me, friend, sender, enemy, stranger], false);
    const [lo, hi] = me < friend ? [me, friend] : [friend, me];
    await h.db.insert(friendships).values({ userLo: lo, userHi: hi, since: new Date() });
    const ask = { source: 'after_game', toUserId: `seat:${m}:0`, matchId: m };
    expect((await call(sender, 'POST', '/api/friends/requests', ask)).status).toBe(200);
    expect((await call(me, 'POST', '/api/blocks', { userId: `seat:${m}:3` })).status).toBe(200);
    const text = await (await call(me, 'GET', `/api/friends?match=${m}`)).text();
    expect(text).not.toContain(stranger);
    const { refs } = JSON.parse(text) as { refs: { userId: string; ref: string }[] };
    expect(refs.sort((x, y) => (x.ref < y.ref ? -1 : 1))).toEqual([
      { userId: friend, ref: `seat:${m}:1` },
      { userId: sender, ref: `seat:${m}:2` },
      { userId: enemy, ref: `seat:${m}:3` },
    ]);
    const outsider = await user();
    for (const [who, id] of [
      [outsider, m],
      [me, 'nonsense'],
    ] as const) {
      const res = await call(who, 'GET', `/api/friends?match=${id}`);
      expect(((await res.json()) as { refs: unknown }).refs).toEqual([]);
    }
    expect(await (await call(me, 'GET', '/api/friends')).json()).not.toHaveProperty('refs');
  });
});
