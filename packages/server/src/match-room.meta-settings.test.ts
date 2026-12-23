/** #113 part 2: the start settings carry the host's seat for the meta job (S06), and no rematch flag on a new room. */
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import type { Server } from '@colyseus/core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { StorageHealth, type MatchStore } from './persistence.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 19_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

class FakeStore implements MatchStore {
  readonly machineId = 'm-test';
  started: unknown = undefined;
  createWaiting = (): Promise<void> => Promise.resolve();
  start: MatchStore['start'] = (_id, _seats, _now, settings) => {
    this.started = settings;
    return Promise.resolve();
  };
  append: MatchStore['append'] = () => Promise.resolve({ ok: true });
  finish = (): Promise<void> => Promise.resolve();
  ping = (): Promise<void> => Promise.resolve();
  abandon = (): Promise<void> => Promise.resolve();
}

let server: Server;
const store = new FakeStore();

beforeAll(async () => {
  MatchRoom.persistence = { store, health: new StorageHealth() };
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.persistence = null;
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

it('the host’s seat is stored with the start settings; a new room is not a rematch', async () => {
  const room: Room = await new Client(ENDPOINT).create(MATCH_ROOM, {
    protocolVersion: PROTOCOL_VERSION,
    seats: 2,
  });
  room.reconnection.enabled = false;
  let seat: number | null | undefined;
  room.onMessage('welcome', (m: unknown) => {
    const msg = ServerMessage.parse(m);
    if (msg.type === 'welcome') seat = msg.seat;
  });
  for (const t of [
    'joined',
    'lobby',
    'state',
    'timers',
    'events',
    'notice',
    'accepted',
    'rejected',
  ])
    room.onMessage(t, () => undefined);
  await new Promise((r) => setTimeout(r, 50));
  room.send('host', { type: 'start' });
  const mine = await until(() => (seat === undefined ? undefined : seat), 'welcome');
  const settings = await until(
    () => store.started as { hostSeat?: number; rematch?: boolean } | undefined,
    'start write',
  );
  expect(mine).not.toBeNull();
  expect(settings.hostSeat).toBe(mine);
  expect(settings.rematch).toBeUndefined();
  await room.leave();
});
