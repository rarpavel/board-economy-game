/**
 * Spec §25 З900, З901 on Postgres: a room of a person at the expert level plays expert bots, says so before the start in a
 * way an older client reads, and names each bot's character; one at a lower level hears neither message.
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

const PORT = 35_000 + (process.pid % 1000);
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
  const store = new PgMatchStore(h.db, `m-expert-bots-${process.pid}`, 'test');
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
  for (const t of [
    'joined',
    'lobby',
    'welcome',
    'state',
    'timers',
    'lobbyBotLevel',
    'lobbyBotExpert',
    'botStyles',
  ]) {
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

async function solo(token: string): Promise<{ inbox: ServerMessage[]; level: string | null }> {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  const room = await c.create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 4 });
  const inbox = inboxOf(room);
  await until(() => inbox.find((m) => m.type === 'lobbyBotLevel'), 'lobbyBotLevel');
  room.send('host', { type: 'start' });
  const welcome = await until(() => inbox.find((m) => m.type === 'welcome'), 'welcome');
  if (welcome.type !== 'welcome') throw new Error('welcome');
  await until(() => inbox.find((m) => m.type === 'timers'), 'timers');
  let level: string | null = null;
  for (let i = 0; i < 100 && level === null; i++) {
    const rows = await h.db
      .select({ botLevel: matchSeats.botLevel })
      .from(matchSeats)
      .where(eq(matchSeats.matchId, welcome.matchId));
    level = rows.find((r) => r.botLevel !== null)?.botLevel ?? null;
    if (level === null) await new Promise((r) => setTimeout(r, 20));
  }
  await room.leave();
  return { inbox, level };
}

it('expert: «medium» for an older client, then the level above it, then three characters', async () => {
  const { inbox, level } = await solo(await guest('expert', null));
  expect(level).toBe('expert');
  const lobby = inbox.filter((m) => m.type === 'lobbyBotLevel' || m.type === 'lobbyBotExpert');
  expect(lobby.slice(0, 2)).toEqual([
    { type: 'lobbyBotLevel', level: 'medium' },
    { type: 'lobbyBotExpert' },
  ]);
  const styles = await until(() => inbox.find((m) => m.type === 'botStyles'), 'botStyles');
  if (styles.type !== 'botStyles') throw new Error('botStyles');
  expect(new Set(styles.seats.map((x) => x.style)).size).toBe(3);
});

it('medium: no new messages', async () => {
  const { inbox, level } = await solo(await guest('expert', 'medium'));
  expect(level).toBe('medium');
  expect(inbox.some((m) => m.type === 'lobbyBotExpert' || m.type === 'botStyles')).toBe(false);
});
