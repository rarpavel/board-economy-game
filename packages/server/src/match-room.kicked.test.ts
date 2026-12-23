/** D275 (scenario audit r1 M-7): a user the host removed cannot come back with the room's code; others still can. */
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 36_000 + (process.pid % 1000);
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
});

async function guest(): Promise<Client> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const c = new Client(ENDPOINT);
  c.auth.token = ((await res.json()) as { token: string }).token;
  return c;
}

interface Tracked {
  readonly room: Room;
  readonly lobby: () => Extract<ServerMessage, { type: 'lobby' }> | undefined;
}
function track(room: Room): Tracked {
  let lobby: Extract<ServerMessage, { type: 'lobby' }> | undefined;
  room.onMessage('*', (type: unknown, m: unknown) => {
    if (type !== 'lobby') return;
    const msg = ServerMessage.parse(m);
    if (msg.type === 'lobby') lobby = msg;
  });
  room.reconnection.enabled = false;
  return { room, lobby: () => lobby };
}

async function until<T>(get: () => T | undefined): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timed out');
}

it('a kicked user is refused with 403 «kicked»; a new friend still joins', async () => {
  const host = track(
    await (await guest()).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 4 }),
  );
  const code = (await until(host.lobby)).code;
  const outcast = await guest();
  const b = track(await outcast.join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }));
  await until(() => (host.lobby()?.members.length === 2 ? true : undefined));
  const slot = host.lobby()?.members.find((m) => m.slot !== host.lobby()?.host)?.slot;
  host.room.send('host', { type: 'kick', slot });
  await until(() => (host.lobby()?.members.length === 1 ? true : undefined));
  void b;

  let refusal: { code: unknown; message: string } | null = null;
  try {
    await outcast.join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code });
  } catch (e) {
    const err = e as { code?: unknown; message?: unknown };
    refusal = { code: err.code, message: String(err.message) };
  }
  expect(refusal).toEqual({ code: 403, message: 'kicked' });

  const friend = track(
    await (await guest()).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  await until(() => (host.lobby()?.members.length === 2 ? true : undefined));
  await friend.room.leave();
  await host.room.leave();
});
