/** Spec §25 З5: a «Перша гра» room tells its bots who the newcomer is, so easy bots leave the cheapest group to them. */
import { matchMaker, type Server } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import type { Table } from '@rollisle/bots';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FirstGameStore } from './accounts/first-game.ts';
import { createAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import type { Match } from './match.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 32_500 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

const freshFirstGames: FirstGameStore = { claim: () => Promise.resolve(true) };

let server: Server;

beforeAll(async () => {
  const auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.firstGame = freshFirstGames;
  MatchRoom.botDelayMs = 60_000;
  server = createGameServer({ auth });
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.firstGame = null;
  MatchRoom.botDelayMs = 2000;
  await server.gracefullyShutdown(false);
});

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

describe('«Перша гра» room bots (spec §25 З5)', () => {
  it('the bots see the person as the newcomer of a first game', async () => {
    const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
    const { token } = (await res.json()) as { token: string };
    const c = new Client(ENDPOINT);
    c.auth.token = token;
    const room = await c.create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 2,
      limitMin: 60,
      hints: false,
      preset: 'firstGame',
    });
    room.reconnection.enabled = false;
    const inner = matchMaker.getLocalRoomById(room.roomId) as unknown as {
      match: Match | null;
      bots: { table: Table } | null;
    };
    const table = await until(
      () => (inner.match !== null ? inner.bots?.table : undefined),
      'match start',
    );
    const match = inner.match;
    if (match === null) throw new Error('no match');
    const person = match.state.seats
      .filter((s) => !s.playerRef.startsWith('bot'))
      .map((s) => s.seat);
    expect(person).toHaveLength(1);
    expect(table.firstGame).toBe(true);
    expect(table.humans).toEqual(person);
    expect(table.newcomers).toEqual(person);
    await room.leave();
  });
});
