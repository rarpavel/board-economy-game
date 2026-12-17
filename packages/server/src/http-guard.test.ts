/** #70: matchmaking limits and the WebSocket cap by the trusted client IP, over a real HTTP server. */
import { createServer, request, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guardHttpServer } from './http-guard.ts';
import {
  CLIENT_IP_HEADER,
  LIMITS,
  MAX_SOCKETS_PER_IP,
  MemoryRateLimitStore,
} from './rate-limit.ts';
import { createGameServer } from './server.ts';

const PORT = 31_000 + (process.pid % 1000);
const BASE = `http://127.0.0.1:${PORT}`;
/** The test's stand-in for fly-client-ip: a header only "our proxy" sets. */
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

let ipN = 0;
const freshIp = (): string => `203.0.113.${++ipN}`;

function matchmake(method: string, room: string, body: unknown, ip: string | null) {
  return fetch(`${BASE}/matchmake/${method}/${room}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(ip === null ? {} : { [IP_HEADER]: ip }),
      // A client's own value is replaced by the server.
      [CLIENT_IP_HEADER]: '198.51.100.250',
    },
    body: JSON.stringify(body),
  });
}

const create = (ip: string | null) =>
  matchmake('create', 'match', { protocolVersion: PROTOCOL_VERSION, seats: 2 }, ip);
const joinCode = (code: string, ip: string) =>
  matchmake('join', 'match', { protocolVersion: PROTOCOL_VERSION, code }, ip);

async function codeOfNewRoom(ip: string): Promise<string> {
  const res = await create(ip);
  expect(res.status).toBe(200);
  const { roomId } = (await res.json()) as { roomId: string };
  const rooms = await matchMaker.query({ roomId });
  const code = (rooms[0]?.metadata as { code?: string } | undefined)?.code;
  if (code === undefined) throw new Error('no code');
  return code;
}

describe('matchmaking limits (#70)', () => {
  it('code guessing: the 11th wrong code from one IP in 10 min is 429; another IP still joins', async () => {
    const guesser = freshIp();
    for (let i = 0; i < LIMITS.codeMiss.max; i++) {
      const res = await joinCode('WWWWWW', guesser);
      expect(res.status).not.toBe(429);
      expect(res.ok).toBe(false);
    }
    expect((await joinCode('WWWWWW', guesser)).status).toBe(429);
    const code = await codeOfNewRoom(freshIp());
    // The guesser is refused even with the right code; a friend on another address gets in.
    expect((await joinCode(code, guesser)).status).toBe(429);
    expect((await joinCode(code, freshIp())).status).toBe(200);
  });

  it(`room creation: ${LIMITS.createIp.max} per 10 min per IP; a forged ${CLIENT_IP_HEADER} changes nothing`, async () => {
    const ip = freshIp();
    for (let i = 0; i < LIMITS.createIp.max; i++) expect((await create(ip)).status).toBe(200);
    const refused = await create(ip);
    expect(refused.status).toBe(429);
    expect(JSON.stringify(await refused.json())).toMatch(/retry after \d+ s/);
    expect((await create(freshIp())).status).toBe(200);
  });

  it(`spectator joins: ${LIMITS.spectate.max} per 10 min per IP`, async () => {
    const ip = freshIp();
    const spectate = () =>
      matchmake(
        'joinById',
        '00000000-0000-4000-8000-000000000000',
        { protocolVersion: PROTOCOL_VERSION, matchId: 'x', spectate: true },
        ip,
      );
    for (let i = 0; i < LIMITS.spectate.max; i++) expect((await spectate()).status).not.toBe(429);
    expect((await spectate()).status).toBe(429);
  });

  it('requests from this machine are not limited (local play, test harnesses)', async () => {
    for (let i = 0; i <= LIMITS.createIp.max; i++) expect((await create(null)).status).toBe(200);
  });
});

describe('open WebSockets per IP (#70)', () => {
  let http: HttpServer;
  let port = 0;
  const held: { destroy(): void }[] = [];
  beforeAll(async () => {
    http = createServer();
    guardHttpServer(http, { header: IP_HEADER });
    // Stands in for the WebSocket transport: an accepted upgrade stays open.
    http.on('upgrade', (_req, socket) => {
      held.push(socket);
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
      );
    });
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    port = (http.address() as AddressInfo).port;
  });
  afterAll(async () => {
    for (const s of held) s.destroy();
    await new Promise((r) => http.close(r));
  });

  const upgrade = (ip: string): Promise<{ status: number; close(): void }> =>
    new Promise((resolve, reject) => {
      const req = request({
        port,
        host: '127.0.0.1',
        headers: { Connection: 'Upgrade', Upgrade: 'websocket', [IP_HEADER]: ip },
      });
      req.on('upgrade', (res, socket) =>
        resolve({ status: res.statusCode ?? 0, close: () => socket.destroy() }),
      );
      req.on('response', (res) =>
        resolve({ status: res.statusCode ?? 0, close: () => res.destroy() }),
      );
      req.on('error', reject);
      req.end();
    });

  it(`the ${MAX_SOCKETS_PER_IP + 1}th open socket of one IP is refused; a closed one frees its place`, async () => {
    const ip = freshIp();
    const open = [];
    for (let i = 0; i < MAX_SOCKETS_PER_IP; i++) {
      const u = await upgrade(ip);
      expect(u.status).toBe(101);
      open.push(u);
    }
    expect((await upgrade(ip)).status).toBe(429);
    expect((await upgrade(freshIp())).status).toBe(101);
    for (const s of held.splice(0, 1)) s.destroy();
    await new Promise((r) => setTimeout(r, 50));
    expect((await upgrade(ip)).status).toBe(101);
    for (const u of open) u.close();
  });
});
