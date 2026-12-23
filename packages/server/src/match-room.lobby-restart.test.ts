/** Network audit r1 L2: a restart closes a waiting room with its own code, so its members can be told why. */
import { matchMaker, type Server } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ROOM_RESTART_CLOSE_CODE } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 37_000 + (process.pid % 1000);
let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

describe('a restart and the waiting room', () => {
  it('closes it with ROOM_RESTART_CLOSE_CODE', async () => {
    const room = await new Client(`http://127.0.0.1:${PORT}`).create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 3,
    });
    room.reconnection.enabled = false;
    const closed = new Promise<number>((r) => room.onLeave.once((code: number) => r(code)));
    const local = matchMaker.getLocalRoomById(room.roomId) as MatchRoom | undefined;
    if (local === undefined) throw new Error('room not in this process');
    await local.prepareShutdown();
    expect(await closed).toBe(ROOM_RESTART_CLOSE_CODE);
  });
});
