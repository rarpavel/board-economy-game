/** D83: host commands share the seat's token bucket; a repeated setting sends no new lobby. */
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 33_000 + (process.pid % 1000);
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

const count = (p: Player, type: ServerMessage['type']): number =>
  p.inbox.filter((m) => m.type === type).length;
const rejectedWith = (p: Player, code: string): number =>
  p.inbox.filter((m) => m.type === 'rejected' && m.code === code).length;

describe('host commands under the room rate limit', () => {
  it('a burst of host commands is cut at the bucket; the others get one lobby per real change', async () => {
    const host = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 3,
      }),
    );
    const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
    const guest = track(
      await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(host, 'lobby')?.members.length === 2 ? true : undefined), 'guest in');
    await new Promise((r) => setTimeout(r, 100));
    const lobbiesBefore = count(guest, 'lobby');

    // The same setting again and again: one change, one lobby.
    for (let i = 0; i < 200; i++)
      host.room.send('host', { type: 'settings', settings: { calmPace: true } });
    // A member who is not the host: refused, and cut at the bucket too.
    for (let i = 0; i < 200; i++) guest.room.send('host', { type: 'start' });
    await until(
      () =>
        rejectedWith(host, 'RATE_LIMITED') > 0 && rejectedWith(guest, 'RATE_LIMITED') > 0
          ? true
          : undefined,
      'rate limited',
    );
    await new Promise((r) => setTimeout(r, 200));
    expect(count(guest, 'lobby') - lobbiesBefore).toBe(1);
    expect(last(guest, 'lobby')?.settings?.calmPace).toBe(true);
    // Burst 20 (D83): far fewer answers than commands.
    expect(rejectedWith(guest, 'NOT_HOST')).toBeLessThanOrEqual(25);
    expect(rejectedWith(host, 'RATE_LIMITED')).toBeGreaterThan(150);

    // After a pause the host is heard again.
    await new Promise((r) => setTimeout(r, 1_100));
    host.room.send('host', { type: 'settings', settings: { calmPace: false } });
    await until(
      () => (last(guest, 'lobby')?.settings?.calmPace === false ? true : undefined),
      'change after the pause',
    );
    for (const p of [host, guest]) void p.room.leave();
  });
});
