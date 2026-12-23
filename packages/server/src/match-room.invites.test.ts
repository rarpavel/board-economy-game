/** #99: what the invites API reads from a waiting room, and the host-only «Гравець не може приєднатися» notice. */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 13_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

function track(room: Room): ServerMessage[] {
  const inbox: ServerMessage[] = [];
  for (const t of ['lobby', 'notice', 'welcome', 'state'])
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  return inbox;
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

describe('invites in the room (#99)', () => {
  it('waiting room info, cannotJoin to the host only, nothing once started', async () => {
    const host = await new Client(ENDPOINT).create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 3,
    });
    const hostInbox = track(host);
    const lobby = await until(
      () =>
        hostInbox.find((m): m is Extract<ServerMessage, { type: 'lobby' }> => m.type === 'lobby'),
      'lobby',
    );
    const guest = await new Client(ENDPOINT).join(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      code: lobby.code,
    });
    const guestInbox = track(guest);
    const room = matchMaker.getLocalRoomById(host.roomId) as unknown as MatchRoom;
    await until(() => (room.waitingRoom?.taken === 2 ? true : undefined), 'two members');
    // No auth here: no user ids.
    expect(room.waitingRoom).toEqual({ code: lobby.code, hostUserId: null, taken: 2, seats: 3 });

    room.notifyHostCannotJoin();
    const n = await until(() => hostInbox.find((m) => m.type === 'notice'), 'host notice');
    expect(n).toMatchObject({ type: 'notice', notice: { kind: 'cannotJoin' } });
    await new Promise((r) => setTimeout(r, 100));
    expect(guestInbox.some((m) => m.type === 'notice')).toBe(false);

    host.send('host', { type: 'start' });
    await until(() => hostInbox.find((m) => m.type === 'welcome'), 'welcome');
    expect(room.waitingRoom).toBeNull();
    await host.leave();
    await guest.leave();
  });
});
