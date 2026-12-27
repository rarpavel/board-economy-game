/** Scenario audit r3 g1 M-3 (З211): a full room under five seats tells the refused person to ask the host. */
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 9_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'timers',
  'events',
  'accepted',
  'rejected',
  'notice',
];

let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly room: Room;
  readonly inbox: ServerMessage[];
}

function track(room: Room): Player {
  const inbox: ServerMessage[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  return { room, inbox };
}

function last<T extends ServerMessage['type']>(
  p: Player,
  type: T,
): Extract<ServerMessage, { type: T }> | undefined {
  for (let i = p.inbox.length - 1; i >= 0; i--) {
    const m = p.inbox[i];
    if (m?.type === type) return m as Extract<ServerMessage, { type: T }>;
  }
  return undefined;
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

describe('full room refusal', () => {
  it('names the host while a seat can still be added, not at five', async () => {
    const host = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 2,
      }),
    );
    const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
    await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code });
    await until(() => (last(host, 'lobby')?.members.length === 2 ? true : undefined), 'two');
    await expect(
      new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    ).rejects.toMatchObject({ code: 403, message: 'room is full, host can add a seat' });

    host.room.send('host', { type: 'seats', seats: 5 });
    await until(() => (last(host, 'lobby')?.seats === 5 ? true : undefined), 'five seats');
    for (let i = 0; i < 3; i++)
      await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code });
    await until(() => (last(host, 'lobby')?.members.length === 5 ? true : undefined), 'five');
    await expect(
      new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    ).rejects.toMatchObject({ code: 403, message: 'room is full' });
  });
});
