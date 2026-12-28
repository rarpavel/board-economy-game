/**
 * Backlog C06 (spec §25 З452, D712): a player without a tag gets one at the first join, so the room's `players` name
 * them as the friends list will («Тарас #8373») from the start, not only after a rejoin. Tags already drawn stay;
 * the friend code is not drawn by a match.
 */
import { createServer } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth } from './auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { users } from './db/schema.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

/** A port the OS has just given out (tech-lead audit r1 M1). */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

let ENDPOINT = '';
let h: DbHandle;
let server: Server;
const made: string[] = [];

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  const auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: h.db,
    webOrigin: null,
    rateLimit: false,
  });
  MatchRoom.auth = auth;
  const port = await freePort();
  ENDPOINT = `http://127.0.0.1:${port}`;
  server = createGameServer({ auth, db: h.db });
  await server.listen(port);
});

afterAll(async () => {
  MatchRoom.auth = null;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
  if (made.length > 0) await h.db.delete(users).where(inArray(users.id, made));
  await h.close();
});

async function guest(): Promise<{ token: string; id: string }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const body = (await res.json()) as { token: string; user: { id: string } };
  made.push(body.user.id);
  return { token: body.token, id: body.user.id };
}

function inboxOf(room: Room): ServerMessage[] {
  const inbox: ServerMessage[] = [];
  for (const t of ['lobby', 'welcome', 'players']) {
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

async function tagInDb(id: string): Promise<number | null> {
  const [u] = await h.db.select({ tag: users.tag }).from(users).where(eq(users.id, id));
  return u?.tag ?? null;
}

async function codeInDb(id: string): Promise<string | null> {
  const [u] = await h.db.select({ code: users.friendCode }).from(users).where(eq(users.id, id));
  return u?.code ?? null;
}

it('a guest with no tag has one in `players` from the start, the one stored for them', async () => {
  const a = await guest();
  const b = await guest();
  // A set tag stays as it is.
  await h.db.update(users).set({ tag: 42 }).where(eq(users.id, a.id));
  expect(await tagInDb(b.id)).toBeNull();
  const ca = new Client(ENDPOINT);
  ca.auth.token = a.token;
  const roomA = await ca.create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 });
  const inboxA = inboxOf(roomA);
  const lobby = await until(() => inboxA.find((m) => m.type === 'lobby'), 'lobby');
  if (lobby.type !== 'lobby') throw new Error('lobby');
  const cb = new Client(ENDPOINT);
  cb.auth.token = b.token;
  const roomB = await cb.join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code: lobby.code });
  const inboxB = inboxOf(roomB);
  await until(
    () => inboxA.find((m) => m.type === 'lobby' && m.members.length === 2),
    'two members',
  );
  roomA.send('host', { type: 'start' });
  const players = await until(
    () => inboxA.find((m) => m.type === 'players' && m.seats.length === 2),
    'players',
  );
  if (players.type !== 'players') throw new Error('players');
  const welcomeB = await until(() => inboxB.find((m) => m.type === 'welcome'), 'welcome B');
  if (welcomeB.type !== 'welcome') throw new Error('welcome');
  const stored = await tagInDb(b.id);
  expect(stored).not.toBeNull();
  expect(players.seats.find((s) => s.seat === welcomeB.seat)?.tag).toBe(stored);
  expect(players.seats.find((s) => s.userId === a.id)?.tag).toBe(42);
  // The friend code still comes with the friends list, not with a match.
  expect(await codeInDb(b.id)).toBeNull();
  await roomA.leave();
  await roomB.leave();
});
