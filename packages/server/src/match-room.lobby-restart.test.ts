/**
 * Network audit r1 L2: a restart tells a waiting room why it closes: `serverMoving`, then the expiry close code an
 * older client already reads as «Кімната закрилася».
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ROOM_EXPIRED_CLOSE_CODE, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 15_000 + (process.pid % 1000);
let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

describe('a restart and the waiting room', () => {
  it('says serverMoving, then closes with the expiry code', async () => {
    const room = await new Client(`http://127.0.0.1:${PORT}`).create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 3,
    });
    room.reconnection.enabled = false;
    const notices: string[] = [];
    room.onMessage('notice', (m: unknown) => {
      const msg = ServerMessage.parse(m);
      if (msg.type === 'notice') notices.push(msg.notice.kind);
    });
    let ready!: () => void;
    const lobby = new Promise<void>((r) => (ready = r));
    room.onMessage('lobby', () => ready());
    for (const t of ['joined', 'lobbyNicks', 'lobbyAppearance', 'roomSkin', 'paying'])
      room.onMessage(t, () => undefined);
    await lobby;
    const closed = new Promise<number>((r) => room.onLeave.once((code: number) => r(code)));
    const local = matchMaker.getLocalRoomById(room.roomId) as MatchRoom | undefined;
    if (local === undefined) throw new Error('room not in this process');
    await local.prepareShutdown();
    expect(await closed).toBe(ROOM_EXPIRED_CLOSE_CODE);
    expect(notices).toEqual(['serverMoving']);
  });
});
