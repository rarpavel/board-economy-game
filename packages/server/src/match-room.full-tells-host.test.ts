/**
 * Scenario audit r5 group 1 L-1 (spec §25 З446): a friend refused because the waiting room is full is no longer a
 * secret to the host: the host's sockets get the «Гравець не може приєднатися» notice (D148 `cannotJoin`).
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 13_000 + (process.pid % 1000);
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

it('a join refused as full tells the host', async () => {
  const host = await client(await guest()).create(MATCH_ROOM, {
    protocolVersion: PROTOCOL_VERSION,
    seats: 2,
  });
  const notices: unknown[] = [];
  host.onMessage('notice', (m: unknown) => notices.push(m));
  const code = await lobbyCode(host);
  const second = await client(await guest()).join(MATCH_ROOM, {
    protocolVersion: PROTOCOL_VERSION,
    code,
  });
  for (const t of ['joined', 'welcome', 'state', 'timers', 'events', 'lobby', 'notice'])
    second.onMessage(t, () => undefined);
  let refused: { code?: unknown } | null = null;
  try {
    await client(await guest()).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code });
  } catch (e) {
    refused = e as { code?: unknown };
  }
  expect(refused?.code).toBe(403);
  for (let i = 0; i < 100 && notices.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
  expect(notices).toContainEqual(
    expect.objectContaining({ type: 'notice', notice: { kind: 'cannotJoin' } }),
  );
  await second.leave();
  await host.leave();
});
