/**
 * Scenario audit r6 group 1 L-1 (spec §25 З403): a guest the host removed while it was away rejoins with its old seat
 * token and is told it was removed («kicked»), not that the room is gone.
 */
import { createServer } from 'node:net';
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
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
let server: Server;
let auth: GameAuth;
beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  const port = await freePort();
  ENDPOINT = `http://127.0.0.1:${port}`;
  server = createGameServer({ auth });
  await server.listen(port);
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
  readonly joined: () => Extract<ServerMessage, { type: 'joined' }> | undefined;
}
function track(room: Room): Tracked {
  let lobby: Extract<ServerMessage, { type: 'lobby' }> | undefined;
  let joined: Extract<ServerMessage, { type: 'joined' }> | undefined;
  room.onMessage('*', (type: unknown, m: unknown) => {
    if (type !== 'lobby' && type !== 'joined') return;
    const msg = ServerMessage.parse(m);
    if (msg.type === 'lobby') lobby = msg;
    if (msg.type === 'joined') joined = msg;
  });
  room.reconnection.enabled = false;
  return { room, lobby: () => lobby, joined: () => joined };
}

async function until<T>(get: () => T | undefined): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timed out');
}

it('the old seat token of a guest removed while away is refused with 403 «kicked»', async () => {
  const host = track(
    await (await guest()).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 4 }),
  );
  const code = (await until(host.lobby)).code;
  const outcast = await guest();
  const b = track(await outcast.join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }));
  const joined = await until(b.joined);
  await until(() => (host.lobby()?.members.length === 2 ? true : undefined));
  // B drops (no «Вийти»); the host removes it meanwhile.
  await b.room.leave(false);
  const slot = host.lobby()?.members.find((m) => m.slot !== host.lobby()?.host)?.slot;
  host.room.send('host', { type: 'kick', slot });
  await until(() => (host.lobby()?.members.length === 1 ? true : undefined));

  let refusal: { code: unknown; message: string } | null = null;
  try {
    await outcast.joinById(joined.matchId, {
      protocolVersion: PROTOCOL_VERSION,
      matchId: joined.matchId,
      seatToken: joined.seatToken,
    });
  } catch (e) {
    const err = e as { code?: unknown; message?: unknown };
    refusal = { code: err.code, message: String(err.message) };
  }
  expect(refusal).toEqual({ code: 403, message: 'kicked' });

  // Another guest's stale token still reads as before (a gone seat, not a removal).
  let other: { code: unknown; message: string } | null = null;
  try {
    await (
      await guest()
    ).joinById(joined.matchId, {
      protocolVersion: PROTOCOL_VERSION,
      matchId: joined.matchId,
      seatToken: joined.seatToken,
    });
  } catch (e) {
    const err = e as { code?: unknown; message?: unknown };
    other = { code: err.code, message: String(err.message) };
  }
  expect(other).toEqual({ code: 403, message: 'no seat' });
  await host.room.leave();
});
