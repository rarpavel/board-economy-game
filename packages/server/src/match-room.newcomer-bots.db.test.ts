/**
 * Spec §25 З5 on Postgres: a newcomer alone with bots gets the first game's bots outside the «Перша гра» preset too
 * (round-5 audit u4 M3), and the match keeps them across a restart; a player with a finished match and a room with
 * two people keep the usual bots.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import type { Table } from '@rollisle/bots';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth } from './auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { matches, users } from './db/schema.ts';
import { MatchRoom } from './match-room.ts';
import type { Match } from './match.ts';
import { StorageHealth } from './persistence.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 11_000 + (process.pid % 1000);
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
  const store = new PgMatchStore(h.db, `m-newcomer-bots-${process.pid}`, 'test');
  MatchRoom.persistence = { store, health: new StorageHealth() };
  MatchRoom.auth = auth;
  MatchRoom.botDelayMs = 60_000;
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.persistence = null;
  MatchRoom.auth = null;
  MatchRoom.botDelayMs = BOT_DELAY_MS;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
  await h.close();
});

async function guest(): Promise<{ token: string; id: string }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { token: body.token, id: body.user.id };
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 500; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

interface Inner {
  match: Match | null;
  bots: { table: Table } | null;
  roomId: string;
  code: string | null;
}

function inner(room: Room): Inner {
  return matchMaker.getLocalRoomById(room.roomId) as unknown as Inner;
}

async function open(token: string): Promise<Room> {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  const room = await c.create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 4 });
  room.reconnection.enabled = false;
  room.onMessage('*', () => {});
  await until(() => (inner(room).code !== null ? true : undefined), 'waiting room');
  return room;
}

async function start(room: Room): Promise<{ table: Table; people: number[]; matchId: string }> {
  room.send('host', { type: 'start' });
  const r = inner(room);
  const table = await until(() => (r.match !== null ? r.bots?.table : undefined), 'match start');
  const match = r.match;
  if (match === null) throw new Error('no match');
  const people = match.state.seats.filter((s) => !s.playerRef.startsWith('bot')).map((s) => s.seat);
  return { table, people, matchId: r.roomId };
}

async function storedSettings(matchId: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 100; i++) {
    const [row] = await h.db
      .select({ settings: matches.settings, status: matches.status })
      .from(matches)
      .where(eq(matches.id, matchId));
    // The waiting room already stores its creation options; the match's own settings come with status 'playing'
    // (startMatch writes both in one update), so a read before the start does not count.
    const s = row?.settings as Record<string, unknown> | undefined;
    if (row?.status === 'playing' && s?.['protocolVersion'] !== undefined) return s;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('settings not stored');
}

describe('newcomer solo room bots (spec §25 З5)', () => {
  it('a newcomer alone with bots: the bots play as in «Перша гра», stored for a restart', async () => {
    const a = await guest();
    const room = await open(a.token);
    const { table, people, matchId } = await start(room);
    expect(people).toHaveLength(1);
    expect(table.firstGame).toBe(true);
    expect(table.newcomers).toEqual(people);
    expect((await storedSettings(matchId))['newcomerBots']).toBe(true);
    await room.leave();
  });

  it('a player with a finished match: the usual bots', async () => {
    const a = await guest();
    await h.db.update(users).set({ finishedMatches: 1 }).where(eq(users.id, a.id));
    const room = await open(a.token);
    const { table, matchId } = await start(room);
    expect(table.firstGame).toBeUndefined();
    expect(table.newcomers).toEqual([]);
    expect((await storedSettings(matchId))['newcomerBots']).toBeUndefined();
    await room.leave();
  });

  it('two newcomers with bots: the usual bots', async () => {
    const a = await guest();
    const b = await guest();
    const room = await open(a.token);
    const cb = new Client(ENDPOINT);
    cb.auth.token = b.token;
    const other = await cb.join(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      code: inner(room).code,
    });
    other.reconnection.enabled = false;
    other.onMessage('*', () => {});
    await new Promise((r) => setTimeout(r, 100));
    const { table, people } = await start(room);
    expect(people).toHaveLength(2);
    expect(table.firstGame).toBeUndefined();
    expect(table.newcomers).toEqual([]);
    await other.leave();
    await room.leave();
  });
});
