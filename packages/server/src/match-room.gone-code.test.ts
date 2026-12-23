/**
 * Scenario audit r1 H-3, H-4: the code of a room that ended here lately is «Цієї кімнати вже немає» (410 «room
 * gone»), not a wrong code, and it does not use up the address's code-guessing misses that friends on one Wi‑Fi
 * share.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LIMITS, MemoryRateLimitStore } from './rate-limit.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 12_000 + (process.pid % 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const IP_HEADER = 'x-test-client-ip';

let server: Server;
beforeAll(async () => {
  server = createGameServer({
    ipPolicy: { header: IP_HEADER },
    limits: new MemoryRateLimitStore(),
  });
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

const joinCode = (code: string, ip: string) =>
  fetch(`${BASE}/matchmake/join/${MATCH_ROOM}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', [IP_HEADER]: ip },
    body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, code }),
  });

it('a gone room’s code is 410 «room gone» and no missed guess; a never-used code still is', async () => {
  const room = await new Client(BASE).create(MATCH_ROOM, {
    protocolVersion: PROTOCOL_VERSION,
    seats: 2,
  });
  const code = await new Promise<string>((resolve) => {
    room.onMessage('lobby', (m: unknown) => {
      const msg = ServerMessage.parse(m);
      if (msg.type === 'lobby') resolve(msg.code);
    });
    room.onMessage('joined', () => undefined);
  });
  const roomId = room.roomId;
  await room.leave();
  for (let i = 0; i < 300 && matchMaker.getLocalRoomById(roomId) !== undefined; i++)
    await new Promise((r) => setTimeout(r, 10));
  expect(matchMaker.getLocalRoomById(roomId)).toBeUndefined();

  const ip = '203.0.113.77';
  // More tries than the misses allowed: none of them counts.
  for (let i = 0; i <= LIMITS.codeMiss.max; i++) {
    const res = await joinCode(code, ip);
    expect(res.status).toBe(410);
  }
  const fresh = code === 'WWWWWW' ? 'WWWWWX' : 'WWWWWW';
  const miss = await joinCode(fresh, ip);
  expect(miss.status).not.toBe(410);
  expect(miss.status).not.toBe(429);
});
