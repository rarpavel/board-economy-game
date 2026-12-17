/**
 * Spec #69 on Postgres: after the start `match_seats.user_id` holds each human's Better Auth user; the journal,
 * snapshots and the match row hold no user id or nick (D90); a finished match counts for its players (D118).
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth } from './auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { journal, matchSeats, matches, snapshots, users } from './db/schema.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth } from './persistence.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 31_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

let h: DbHandle;
let server: Server;
let store: PgMatchStore;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  const auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: h.db,
    webOrigin: null,
    rateLimit: false,
  });
  store = new PgMatchStore(h.db, `m-auth-test-${process.pid}`, 'test');
  MatchRoom.persistence = { store, health: new StorageHealth() };
  MatchRoom.auth = auth;
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.persistence = null;
  MatchRoom.auth = null;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
  await h.close();
});

async function guest(): Promise<{ token: string; id: string; nick: string }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const body = (await res.json()) as { token: string; user: { id: string; nick: string } };
  return { token: body.token, id: body.user.id, nick: body.user.nick };
}

function inboxOf(room: Room): ServerMessage[] {
  const inbox: ServerMessage[] = [];
  for (const t of ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'notice']) {
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  }
  return inbox;
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 500; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

it('seats carry the user ids; journal, snapshots and the match row carry no id or nick', async () => {
  const a = await guest();
  const b = await guest();
  const ca = new Client(ENDPOINT);
  ca.auth.token = a.token;
  const roomA = await ca.create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 });
  const inboxA = inboxOf(roomA);
  const lobby = await until(() => inboxA.find((m) => m.type === 'lobby'), 'lobby');
  if (lobby.type !== 'lobby') throw new Error('lobby');
  // A fresh guest with stored matches counted is a newcomer (D132).
  expect(lobby.members).toEqual([{ slot: 0, connected: true, newcomer: true }]);
  const cb = new Client(ENDPOINT);
  cb.auth.token = b.token;
  const roomB = await cb.join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code: lobby.code });
  await until(
    () => inboxA.find((m) => m.type === 'lobby' && m.members.length === 2),
    'two members',
  );
  roomA.send('host', { type: 'start' });
  const welcome = await until(() => inboxA.find((m) => m.type === 'welcome'), 'welcome');
  if (welcome.type !== 'welcome') throw new Error('welcome');
  const matchId = welcome.matchId;

  let rows: { seat: number; userId: string | null; botLevel: string | null }[] = [];
  for (let i = 0; i < 100 && rows.length === 0; i++) {
    rows = await h.db
      .select({ seat: matchSeats.seat, userId: matchSeats.userId, botLevel: matchSeats.botLevel })
      .from(matchSeats)
      .where(eq(matchSeats.matchId, matchId));
    if (rows.length === 0) await new Promise((r) => setTimeout(r, 20));
  }
  expect(
    rows
      .filter((r) => r.botLevel === null)
      .map((r) => r.userId)
      .sort(),
  ).toEqual([a.id, b.id].sort());
  expect(rows.filter((r) => r.botLevel !== null).every((r) => r.userId === null)).toBe(true);

  // Let the first actions reach the journal and the snapshot.
  for (let i = 0; i < 100; i++) {
    const n = await h.db.select().from(journal).where(eq(journal.matchId, matchId));
    if (n.length > 1) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  const text = JSON.stringify([
    await h.db.select().from(journal).where(eq(journal.matchId, matchId)),
    await h.db.select().from(snapshots).where(eq(snapshots.matchId, matchId)),
    await h.db.select().from(matches).where(eq(matches.id, matchId)),
  ]);
  for (const secret of [a.id, b.id, a.nick, b.nick]) expect(text).not.toContain(secret);

  await roomA.leave();
  await roomB.leave();
});

it('a finished match adds one to its players’ finished matches; an abandoned one does not', async () => {
  const a = await guest();
  const b = await guest();
  const seatsOf = (userId: string | null) => [
    { seat: 0, userId, tokenHash: null, botLevel: null },
    { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
  ];
  const finished = crypto.randomUUID();
  await store.createWaiting({ id: finished, code: null, seats: 2, settings: { seats: 2 } });
  await store.start(finished, seatsOf(a.id), new Date());
  await store.finish(finished, new Date());
  const abandoned = crypto.randomUUID();
  await store.createWaiting({ id: abandoned, code: null, seats: 2, settings: { seats: 2 } });
  await store.start(abandoned, seatsOf(b.id), new Date());
  await store.abandon(abandoned, new Date());
  const counts = await h.db
    .select({ id: users.id, n: users.finishedMatches })
    .from(users)
    .where(inArray(users.id, [a.id, b.id]));
  expect(Object.fromEntries(counts.map((c) => [c.id, c.n]))).toEqual({ [a.id]: 1, [b.id]: 0 });
});
