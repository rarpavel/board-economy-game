/**
 * A friend who types the code after «Старт» is told the match has started (409 «match started», «Партія вже йде»),
 * not that the code is wrong; a code that never existed stays a miss. Ux-spec-v2 §6.2, Pasha's report 22.12.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 10_000 + (process.pid % 1000);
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

async function refusal(join: Promise<unknown>): Promise<{ code: unknown; message: string }> {
  try {
    await join;
  } catch (e) {
    const err = e as { code?: unknown; message?: unknown };
    return { code: err.code, message: String(err.message) };
  }
  throw new Error('the join was let in');
}

it('a code join after the start says the match started; an unknown code is still not found', async () => {
  const host = await client(await guest()).create(MATCH_ROOM, {
    protocolVersion: PROTOCOL_VERSION,
    seats: 4,
  });
  const code = await lobbyCode(host);
  host.send('host', { type: 'start' });
  for (let i = 0; i < 300 && !MatchRoom.startedWithCode(code); i++)
    await new Promise((r) => setTimeout(r, 10));
  expect(MatchRoom.startedWithCode(code)).toBe(true);

  const late = await refusal(
    client(await guest()).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  expect(late).toEqual({ code: 409, message: 'match started' });

  const unknown = code === 'ABCDEF' ? 'ABCDEG' : 'ABCDEF';
  const miss = await refusal(
    client(await guest()).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code: unknown }),
  );
  expect(miss.code).not.toBe(409);
  await host.leave();
});
