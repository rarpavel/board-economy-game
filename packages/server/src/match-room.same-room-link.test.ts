/**
 * Scenario audit r7 group 3 L-2 (spec §25 З446): a player in a match started from a room code who opens a link with
 * that code hears from `GET /api/me/match?code=` that it is their own match (`sameRoom`); another code does not.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 12_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

let server: Server;
let auth: GameAuth;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

async function guest(): Promise<string> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  return ((await res.json()) as { token: string }).token;
}

function client(token: string): Client {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  return c;
}

async function lobbyCode(room: Room): Promise<string> {
  return new Promise((resolve) => {
    room.onMessage('lobby', (m: unknown) => {
      const msg = ServerMessage.parse(m);
      if (msg.type === 'lobby') resolve(msg.code);
    });
    for (const t of ['joined', 'welcome', 'state', 'timers', 'events', 'accepted', 'rejected'])
      room.onMessage(t, () => undefined);
  });
}

it('the host of a started match asks with its code: sameRoom; with another code: the old answer', async () => {
  const token = await guest();
  const host = await client(token).create(MATCH_ROOM, {
    protocolVersion: PROTOCOL_VERSION,
    seats: 4,
  });
  const code = await lobbyCode(host);
  host.send('host', { type: 'start' });
  for (let i = 0; i < 300 && !MatchRoom.startedWithCode(code); i++)
    await new Promise((r) => setTimeout(r, 10));
  expect(MatchRoom.startedCodeOf(host.roomId)).toBe(code);
  const ask = async (q: string): Promise<unknown> =>
    (
      await fetch(`${ENDPOINT}/api/me/match${q}`, { headers: { authorization: `Bearer ${token}` } })
    ).json();
  expect(await ask(`?code=${code}`)).toEqual({ matchId: host.roomId, sameRoom: true });
  const other = code.startsWith('A') ? 'B' + code.slice(1) : 'A' + code.slice(1);
  expect(await ask(`?code=${other}`)).toEqual({ matchId: host.roomId });
  expect(await ask('')).toEqual({ matchId: host.roomId });
  await host.leave();
});
