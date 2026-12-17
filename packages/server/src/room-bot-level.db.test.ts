/**
 * #97 decision 2 on Postgres: a solo room's bots play at the player's level (lock, else the earned ladder level);
 * with several humans at the weakest human's level (D120).
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth } from './auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { matchSeats, users } from './db/schema.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth } from './persistence.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 33_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

let h: DbHandle;
let server: Server;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  const auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: h.db,
    webOrigin: null,
    rateLimit: false,
  });
  const store = new PgMatchStore(h.db, `m-bot-level-${process.pid}`, 'test');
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

async function guest(level: string, lock: string | null): Promise<string> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const body = (await res.json()) as { token: string; user: { id: string } };
  await h.db
    .update(users)
    .set({ botLevel: level, botLevelLock: lock })
    .where(eq(users.id, body.user.id));
  return body.token;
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

/** Starts a 3-seat room with these guests (the rest bots) and returns the stored bot level. */
async function botLevelOf(tokens: readonly string[]): Promise<string | null> {
  const rooms: Room[] = [];
  const host = new Client(ENDPOINT);
  host.auth.token = tokens[0] ?? '';
  const roomA = await host.create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 });
  rooms.push(roomA);
  const inbox = inboxOf(roomA);
  const lobby = await until(() => inbox.find((m) => m.type === 'lobby'), 'lobby');
  if (lobby.type !== 'lobby') throw new Error('lobby');
  for (const t of tokens.slice(1)) {
    const c = new Client(ENDPOINT);
    c.auth.token = t;
    rooms.push(await c.join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code: lobby.code }));
  }
  await until(
    () => inbox.find((m) => m.type === 'lobby' && m.members.length === tokens.length),
    'members',
  );
  roomA.send('host', { type: 'start' });
  const welcome = await until(() => inbox.find((m) => m.type === 'welcome'), 'welcome');
  if (welcome.type !== 'welcome') throw new Error('welcome');
  let level: string | null = null;
  for (let i = 0; i < 100 && level === null; i++) {
    const rows = await h.db
      .select({ botLevel: matchSeats.botLevel })
      .from(matchSeats)
      .where(eq(matchSeats.matchId, welcome.matchId));
    level = rows.find((r) => r.botLevel !== null)?.botLevel ?? null;
    if (level === null) await new Promise((r) => setTimeout(r, 20));
  }
  for (const r of rooms) await r.leave();
  return level;
}

it('solo: the lock wins over the earned level; without a lock the earned level', async () => {
  expect(await botLevelOf([await guest('easy', 'medium')])).toBe('medium');
  expect(await botLevelOf([await guest('intermediate', null)])).toBe('intermediate');
});

it('several humans: the weakest effective level (D120)', async () => {
  const strong = await guest('medium', null);
  const weak = await guest('medium', 'easy');
  expect(await botLevelOf([strong, weak])).toBe('easy');
  expect(await botLevelOf([await guest('medium', null), await guest('intermediate', null)])).toBe(
    'intermediate',
  );
});
