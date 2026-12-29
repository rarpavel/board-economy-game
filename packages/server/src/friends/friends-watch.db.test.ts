/**
 * Spec §25 З930: `GET /api/friends` names the match the caller may watch, only for a friend who plays now and only
 * when the room says so; a change of friends, blocks or the visible status tells the rooms.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { friendships, matches, matchSeats, users } from '../db/schema.ts';
import { handleFriends } from './http.ts';

const NOW = new Date('2027-05-06T10:00:00Z');
let h: DbHandle;
let server: Server;
let base = '';
let me = '';
let asked: (readonly string[])[] = [];
let changed: string[] = [];
let answer = new Map<string, string>();

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  const auth = {
    api: { getSession: () => Promise.resolve({ user: { id: me } }) },
  } as unknown as GameAuth;
  server = createServer((req, res) => {
    void handleFriends(
      {
        auth,
        db: h.db,
        limits: null,
        now: () => NOW,
        watched: (viewer, friends) => {
          expect(viewer).toBe(me);
          asked.push(friends);
          return Promise.resolve(answer);
        },
        changed: (id) => changed.push(id),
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
beforeEach(async () => {
  asked = [];
  changed = [];
  answer = new Map();
  me = await user();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'Гравець', lastSeenAt: NOW });
  return id;
}
async function friend(playing: boolean): Promise<string> {
  const id = await user();
  const [userLo, userHi] = me < id ? [me, id] : [id, me];
  await h.db.insert(friendships).values({ userLo, userHi });
  if (playing) {
    const matchId = randomUUID();
    await h.db.insert(matches).values({
      id: matchId,
      status: 'playing',
      ownerMachine: 'm',
      leaseUntil: NOW,
      engineVersion: 'x',
      serverBuild: 'dev',
      protocolVersion: 8,
      seats: 2,
      settings: {},
      createdAt: NOW,
      startedAt: NOW,
    });
    await h.db.insert(matchSeats).values({ matchId, seat: 0, userId: id });
  }
  return id;
}
const rows = async (): Promise<Map<string, Record<string, unknown>>> => {
  const body = (await (await fetch(`${base}/api/friends`)).json()) as {
    friends: { userId: string }[];
  };
  return new Map(body.friends.map((f) => [f.userId, f]));
};

it('only a friend in a match is asked about, and only an allowed one gets `watch`', async () => {
  const [idle, first, second] = [await friend(false), await friend(true), await friend(true)];
  const matchId = randomUUID();
  answer = new Map([
    [first, matchId],
    [idle, matchId],
  ]);
  const got = await rows();
  expect(asked.map((ids) => [...ids].sort())).toEqual([[first, second].sort()]);
  expect(got.get(first)).toMatchObject({ status: { kind: 'inMatch' }, watch: matchId });
  expect(got.get(second)).not.toHaveProperty('watch');
});

it('with nobody in a match the rooms are not asked', async () => {
  await friend(false);
  await rows();
  expect(asked).toEqual([]);
});

it('a write tells the rooms who changed, a read does not', async () => {
  await rows();
  expect(changed).toEqual([]);
  const other = await user();
  const res = await fetch(`${base}/api/blocks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId: other }),
  });
  expect(res.status).toBe(200);
  expect(changed).toEqual([me]);
});
