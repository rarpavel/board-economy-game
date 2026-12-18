/** #72 decision 5, D164: the room names its server build after `welcome` and in the 426 answer. */
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 27_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const BUILD = '0dc8db1a53fc';
let server: Server;

beforeAll(async () => {
  MatchRoom.serverBuild = BUILD;
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
  MatchRoom.serverBuild = 'dev';
});

function inbox(room: Room): ServerMessage[] {
  const got: ServerMessage[] = [];
  for (const t of ['lobby', 'welcome', 'build'] as const) {
    room.onMessage(t, (m: unknown) => got.push(ServerMessage.parse(m)));
  }
  return got;
}

async function until<T>(get: () => T | undefined): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timed out');
}

describe('server build', () => {
  it('follows welcome with the build of this process', async () => {
    const room = await new Client(ENDPOINT).create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 2,
    });
    const got = inbox(room);
    await until(() => got.find((m) => m.type === 'lobby'));
    room.send('host', { type: 'start' });
    const build = await until(() => got.find((m) => m.type === 'build'));
    expect(build).toEqual({ type: 'build', serverBuild: BUILD });
    const types = got.map((m) => m.type);
    expect(types.indexOf('welcome')).toBeLessThan(types.indexOf('build'));
    await room.leave();
  });

  it('names the build in the 426 answer', async () => {
    const err = await new Client(ENDPOINT)
      .create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION + 1, seats: 2 })
      .then(
        () => 'joined',
        (e: unknown) => String(e),
      );
    expect(err).toContain('protocol version');
    expect(err).toContain(`build=${BUILD}`);
  });
});
