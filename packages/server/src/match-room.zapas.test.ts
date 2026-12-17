/** The room sends «Запас» and the turn budget with its timers (#66), over a real Colyseus server. */
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 27_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

describe('timers message with «Запас» (#66)', () => {
  it('every seat starts with reserve + bank, the turn budget is 12 s', async () => {
    const room: Room = await new Client(ENDPOINT).create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 2,
      limitMin: 40,
    });
    const timers: Extract<ServerMessage, { type: 'timers' }>[] = [];
    room.onMessage('timers', (m: unknown) => {
      const msg = ServerMessage.parse(m);
      if (msg.type === 'timers') timers.push(msg);
    });
    for (const t of [
      'joined',
      'lobby',
      'welcome',
      'state',
      'events',
      'accepted',
      'rejected',
      'notice',
    ])
      room.onMessage(t, () => undefined);
    await until(() => (room.roomId === '' ? undefined : true), 'room');
    room.send('host', { type: 'start' });
    const first = await until(() => timers[0], 'timers');
    // 2 players, 40 min: bank 600 s, reserve 60 s (D179).
    expect(first.zapas).toEqual([
      { seat: 0, msLeft: 660_000 },
      { seat: 1, msLeft: 660_000 },
    ]);
    expect(first.turnBudgetMs).toBe(12_000);
    expect(first.turnBudgetMsLeft).toBeNull();
    await room.leave();
  });
});
