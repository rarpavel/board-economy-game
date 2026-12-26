/** Seats of a waiting room changed by the host (scenario audit r2 group 1 M-4), over a real Colyseus server. */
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

describe('seats of a waiting room (scenario audit r2 group 1 M-4, З111)', () => {
  it('the host makes room for a fifth friend; never below the people in it; not after the start', async () => {
    const host = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 2,
      }),
    );
    const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
    const guest = track(
      await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(host, 'lobby')?.members.length === 2 ? true : undefined), 'full');

    // The room is full: a third person is refused.
    await expect(
      new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    ).rejects.toBeDefined();

    // Only the host changes the seats.
    guest.room.send('host', { type: 'seats', seats: 3 });
    expect((await until(() => last(guest, 'rejected'), 'not host')).code).toBe('NOT_HOST');

    host.room.send('host', { type: 'seats', seats: 5 });
    await until(() => (last(guest, 'lobby')?.seats === 5 ? true : undefined), 'guest sees 5');
    // D122: the default limit follows the seats (25 min on 5 players).
    expect(last(guest, 'lobby')?.settings?.limitMin).toBe(25);

    const third = track(
      await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(third, 'lobby')?.members.length === 3 ? true : undefined), 'third in');

    // Not below the people in the room.
    host.room.send('host', { type: 'seats', seats: 2 });
    expect((await until(() => last(host, 'rejected'), 'shrink refused')).code).toBe(
      'INVALID_MESSAGE',
    );
    expect(last(host, 'lobby')?.seats).toBe(5);

    host.room.send('host', { type: 'seats', seats: 4 });
    await until(() => (last(third, 'lobby')?.seats === 4 ? true : undefined), 'back to 4');

    host.room.send('host', { type: 'start' });
    const state = await until(() => last(guest, 'state'), 'state');
    expect(state.state.seats).toHaveLength(4);

    host.room.send('host', { type: 'seats', seats: 5 });
    await until(
      () => (host.inbox.filter((m) => m.type === 'rejected').length === 2 ? true : undefined),
      'after the start',
    );
    expect(last(host, 'rejected')?.code).toBe('WRONG_PHASE');
    for (const p of [host, guest, third]) await p.room.leave();
  });
});
