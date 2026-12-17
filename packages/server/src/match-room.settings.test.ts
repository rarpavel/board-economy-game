/** Host settings in the waiting room (#68), over a real Colyseus server. */
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 28_000 + (process.pid % 1000);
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

describe('room settings (#68)', () => {
  it('only the host edits, before the start; everyone sees the values; the match starts with them', async () => {
    const host = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 3,
      }),
    );
    const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
    expect(last(host, 'lobby')?.settings).toMatchObject({ limitMin: 40, stepSec: 30 });

    // «Без таймерів» alone is fine; a second person makes it lapse.
    host.room.send('host', { type: 'settings', settings: { noTimers: true } });
    await until(
      () => (last(host, 'lobby')?.settings?.noTimers === true ? true : undefined),
      'solo',
    );

    const guest = track(
      await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(
      () => (last(guest, 'lobby')?.members.length === 2 ? true : undefined),
      'guest in lobby',
    );
    expect(last(guest, 'lobby')?.settings?.noTimers).toBe(false);
    expect(last(guest, 'lobby')?.members.every((m) => m.newcomer === false)).toBe(true);

    host.room.send('host', { type: 'settings', settings: { noTimers: true } });
    expect((await until(() => last(host, 'rejected'), 'noTimers refused')).code).toBe(
      'INVALID_MESSAGE',
    );
    guest.room.send('host', { type: 'settings', settings: { limitMin: 60 } });
    expect((await until(() => last(guest, 'rejected'), 'not host')).code).toBe('NOT_HOST');
    host.room.send('host', { type: 'settings', settings: { limitMin: 95 } });
    await until(
      () => (host.inbox.filter((m) => m.type === 'rejected').length === 2 ? true : undefined),
      'bounds',
    );

    host.room.send('host', { type: 'settings', settings: { limitMin: 60, calmPace: true } });
    await until(
      () => (last(guest, 'lobby')?.settings?.limitMin === 60 ? true : undefined),
      'guest sees 60',
    );
    expect(last(guest, 'lobby')?.settings).toMatchObject({ calmPace: true, stepSec: 30 });

    host.room.send('host', { type: 'start' });
    const timers = await until(() => last(guest, 'timers'), 'timers');
    expect(timers.limitMs).toBe(60 * 60_000);
    // Calm: role pick 20 s.
    expect(timers.deadlines[0]?.msLeft).toBeGreaterThan(19_000);

    host.room.send('host', { type: 'settings', settings: { limitMin: 30 } });
    expect(
      (
        await until(
          () =>
            host.inbox.filter((m) => m.type === 'rejected').length === 3
              ? last(host, 'rejected')
              : undefined,
          'after start',
        )
      ).code,
    ).toBe('WRONG_PHASE');
    await host.room.leave();
    await guest.room.leave();
  });
});
