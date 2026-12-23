/**
 * Network audit r1 H2, tech-lead audit r1 H3: a room that closes while storage is down (a match that ended during an
 * outage) hands its unwritten journal over to the process instead of dropping it, and the tail lands once storage
 * is back. `writer.handOver` has its own tests (persistence.hand-over.test.ts); this one checks that the room calls
 * it. A real Colyseus server and SDK client, a fake store.
 */
import { createServer } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { AppendResult } from './db/matches-repo.ts';
import type { JournalEntry } from './match.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth, type MatchStore } from './persistence.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const MESSAGE_TYPES = ['joined', 'lobby', 'welcome', 'state', 'accepted', 'rejected'];

class FakeStore implements MatchStore {
  readonly machineId = 'm-test';
  mode: 'ok' | 'fail' = 'ok';
  readonly written: JournalEntry[] = [];

  createWaiting = (): Promise<void> => Promise.resolve();
  start = (): Promise<void> => Promise.resolve();
  append: MatchStore['append'] = (_, expectedSeq, entries) => {
    if (this.mode === 'fail') return Promise.reject(new Error('db down'));
    expect(expectedSeq).toBe(this.written.length);
    this.written.push(...entries);
    return Promise.resolve<AppendResult>({ ok: true });
  };
  finish = (): Promise<void> => Promise.resolve();
  ping = (): Promise<void> => Promise.resolve();
  abandon = (): Promise<void> => Promise.resolve();
}

/** A port the OS has just given out, so the test needs no fixed range (tech-lead audit r1 M1). */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

let server: Server;
let endpoint = '';
const store = new FakeStore();

beforeAll(async () => {
  MatchRoom.persistence = { store, health: new StorageHealth() };
  const port = await freePort();
  endpoint = `http://127.0.0.1:${port}`;
  server = createGameServer();
  await server.listen(port);
});

afterAll(async () => {
  MatchRoom.persistence = null;
  await server.gracefullyShutdown(false);
});

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 500; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function last<T extends Msg['type']>(inbox: Msg[], type: T): Extract<Msg, { type: T }> | undefined {
  for (let i = inbox.length - 1; i >= 0; i--) {
    const m = inbox[i];
    if (m?.type === type) return m as Extract<Msg, { type: T }>;
  }
  return undefined;
}

it('a room closed while storage is down keeps writing its journal until it lands', async () => {
  const room: Room = await new Client(endpoint).create(MATCH_ROOM, {
    protocolVersion: PROTOCOL_VERSION,
    seats: 2,
  });
  room.reconnection.enabled = false;
  const inbox: Msg[] = [];
  for (const t of MESSAGE_TYPES)
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  await until(() => last(inbox, 'lobby'), 'lobby');
  room.send('host', { type: 'start' });
  const seat = (await until(() => last(inbox, 'welcome'), 'welcome')).seat;
  const state = (await until(() => last(inbox, 'state'), 'state')).state;
  const role = seat === null ? undefined : state.rolePick?.offers[seat]?.[0];
  if (seat === null || role === undefined) throw new Error('no seat');
  await until(() => (store.written.length >= 2 ? true : undefined), 'start written');

  // Storage goes down; the next action is applied and answered but not written.
  store.mode = 'fail';
  room.send('action', {
    clientActionId: '6f1c2a7e-0000-4000-8000-000000000001',
    seatId: seat,
    action: { type: 'PICK_ROLE', role },
  });
  const seq = (await until(() => last(inbox, 'accepted'), 'accepted')).seq;
  const local = matchMaker.getLocalRoomById(room.roomId);
  if (local === undefined) throw new Error('room not in this process');

  // The writer's retries after the room is gone run on process timers scaled by timeScale: keep them short.
  const scale = MatchRoom.timeScale;
  MatchRoom.timeScale = 0.01;
  try {
    // onDispose gives the queue 5 s, then hands the unwritten tail over instead of dropping it.
    await local.disconnect();
    expect(MatchRoom.unwritten.size).toBe(1);
    expect(store.written.length).toBeLessThan(seq);

    store.mode = 'ok';
    await until(() => (MatchRoom.unwritten.size === 0 ? true : undefined), 'journal written');
    // Everything applied is written, in order, without gaps.
    expect(store.written.map((e) => e.seq)).toEqual(store.written.map((_, i) => i + 1));
    expect(store.written.length).toBeGreaterThanOrEqual(seq);
  } finally {
    MatchRoom.timeScale = scale;
  }
}, 20_000);
