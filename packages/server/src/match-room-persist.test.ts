/**
 * The room with write-behind persistence (#63), a real Colyseus server and SDK clients, a fake store: the reply
 * does not wait for storage; a lost optimistic lock closes the room with 4105; a long outage pauses the match;
 * a degraded process refuses new rooms and code joins but keeps rejoins.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { MOVED_CLOSE_CODE, PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { AppendResult } from './db/matches-repo.ts';
import type { JournalEntry } from './match.ts';
import { MatchRoom } from './match-room.ts';
import { STORAGE_PAUSE_MS, StorageHealth, type MatchStore } from './persistence.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 27_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const MESSAGE_TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'timers',
  'events',
  'notice',
  'accepted',
  'rejected',
];

class FakeStore implements MatchStore {
  readonly machineId = 'm-test';
  mode: 'ok' | 'fail' | 'hang' | 'conflict' = 'ok';
  readonly written: JournalEntry[] = [];
  readonly waiting: string[] = [];

  createWaiting = (m: { id: string }): Promise<void> => {
    if (this.mode === 'fail') return Promise.reject(new Error('db down'));
    this.waiting.push(m.id);
    return Promise.resolve();
  };
  start = (): Promise<void> =>
    this.mode === 'fail' ? Promise.reject(new Error('db down')) : Promise.resolve();
  append: MatchStore['append'] = (_, expectedSeq, entries) => {
    if (this.mode === 'hang') return new Promise<AppendResult>(() => undefined);
    if (this.mode === 'fail') return Promise.reject(new Error('db down'));
    if (this.mode === 'conflict') return Promise.resolve({ ok: false, reason: 'conflict' });
    expect(expectedSeq).toBe(this.written.length);
    this.written.push(...entries);
    return Promise.resolve({ ok: true });
  };
  finish = (): Promise<void> => Promise.resolve();
  ping = (): Promise<void> => Promise.resolve();
  abandon = (): Promise<void> => Promise.resolve();
}

let server: Server;
let store: FakeStore;
let health: StorageHealth;

beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.persistence = null;
  await server.gracefullyShutdown(false);
});

function fresh(): void {
  store = new FakeStore();
  health = new StorageHealth();
  MatchRoom.persistence = { store, health };
}

afterEach(() => {
  MatchRoom.now = () => Date.now();
});

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
  readonly closed: Promise<number>;
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of MESSAGE_TYPES) {
    room.onMessage(t, (m: unknown) => {
      inbox.push(ServerMessage.parse(m));
    });
  }
  room.reconnection.enabled = false;
  const closed = new Promise<number>((r) => room.onLeave.once((code: number) => r(code)));
  return { room, inbox, closed };
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function last<T extends Msg['type']>(p: Player, type: T): Extract<Msg, { type: T }> | undefined {
  for (let i = p.inbox.length - 1; i >= 0; i--) {
    const m = p.inbox[i];
    if (m?.type === type) return m as Extract<Msg, { type: T }>;
  }
  return undefined;
}

const refused = (p: Promise<unknown>): Promise<string> =>
  p.then(
    () => 'joined',
    (e: unknown) => String((e as { code?: unknown }).code ?? e),
  );

async function create(seats = 2): Promise<Player> {
  return track(
    await new Client(ENDPOINT).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats }),
  );
}

/** A solo match (1 human + bot) started; returns the player, its seat and the role it was offered. */
async function startSolo(): Promise<{ a: Player; seat: number; role: string }> {
  const a = await create(2);
  await until(() => last(a, 'lobby'), 'lobby');
  a.room.send('host', { type: 'start' });
  const seat = (await until(() => last(a, 'welcome'), 'welcome')).seat;
  const st = (await until(() => last(a, 'state'), 'state')).state;
  const role = seat === null ? undefined : st.rolePick?.offers[seat]?.[0];
  if (seat === null || role === undefined) throw new Error('no seat');
  return { a, seat, role };
}

const pick = (seat: number, role: string, n: number) => ({
  clientActionId: `6f1c2a7e-0000-4000-8000-${n.toString(16).padStart(12, '0')}`,
  seatId: seat,
  action: { type: 'PICK_ROLE', role },
});

/** Moves the room's time (match timers and the Colyseus clock that fires the writer's timers). */
function shiftTime(roomId: string, ms: number): void {
  const room = matchMaker.getLocalRoomById(roomId);
  if (room === undefined) throw new Error('room not in this process');
  const clock = room.clock as unknown as { now: () => number };
  const before = clock.now;
  clock.now = () => before() + ms;
  const now = MatchRoom.now;
  MatchRoom.now = () => now() + ms;
}

describe('match room persistence (#63)', () => {
  it('the reply and the new state do not wait for storage', async () => {
    fresh();
    const { a, seat, role } = await startSolo();
    store.mode = 'hang';
    a.room.send('action', pick(seat, role, 1));
    const acc = await until(() => last(a, 'accepted'), 'accepted');
    expect(acc.seq).toBe(3);
    await until(() => (last(a, 'state')?.state.seq === 3 ? true : undefined), 'state at seq 3');
    expect(store.waiting).toContain(a.room.roomId);
    await a.room.leave();
  });

  it('a lost optimistic lock closes every socket with 4105 and writes nothing more', async () => {
    fresh();
    store.mode = 'conflict';
    const { a } = await startSolo();
    expect(await a.closed).toBe(MOVED_CLOSE_CODE);
    expect(store.written).toEqual([]);
  });

  it('storage down for 5 min pauses the match, rejects actions, then resumes with full timers', async () => {
    fresh();
    const { a, seat, role } = await startSolo();
    await until(() => (store.written.length >= 2 ? true : undefined), 'start written');
    store.mode = 'fail';
    a.room.send('action', pick(seat, role, 1));
    await until(() => last(a, 'accepted'), 'accepted');
    shiftTime(a.room.roomId, STORAGE_PAUSE_MS + 1000);
    const n = await until(
      () => (last(a, 'notice')?.notice.kind === 'storagePause' ? last(a, 'notice') : undefined),
      'storagePause notice',
    );
    expect(n.notice).toEqual({ kind: 'storagePause' });
    const seqAtPause = last(a, 'state')?.state.seq;
    // No countdown runs while the match stands.
    await until(
      () => (last(a, 'timers')?.deadlines.length === 0 ? true : undefined),
      'timers without deadlines',
    );
    // A player who comes back during the pause is told at once.
    const token = (await until(() => last(a, 'joined'), 'joined')).seatToken;
    const again = track(
      await new Client(ENDPOINT).joinById(a.room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: a.room.roomId,
        seatToken: token,
      }),
    );
    await until(
      () => (last(again, 'notice')?.notice.kind === 'storagePause' ? true : undefined),
      'storagePause on rejoin',
    );
    // The old socket was replaced (4103); the test goes on with the new one.
    const p = again;

    p.room.send('action', pick(seat, role, 2));
    const r = await until(
      () => (last(p, 'rejected')?.code === 'STORAGE_PAUSED' ? last(p, 'rejected') : undefined),
      'STORAGE_PAUSED',
    );
    expect(r.clientActionId).toBe(pick(seat, role, 2).clientActionId);
    // Timers stand: an hour later nothing has moved.
    shiftTime(p.room.roomId, 60 * 60_000);
    await new Promise((r) => setTimeout(r, 200));
    expect(last(p, 'state')?.state.seq).toBe(seqAtPause);

    store.mode = 'ok';
    await until(
      () => (last(p, 'notice')?.notice.kind === 'resumed' ? true : undefined),
      'resumed notice',
    );
    // Everything applied is written, in order, without gaps.
    expect(store.written.map((e) => e.seq)).toEqual(store.written.map((_, i) => i + 1));
    expect(store.written.length).toBe(seqAtPause);
    const t = await until(
      () => (last(p, 'timers')?.deadlines.length === 1 ? last(p, 'timers') : undefined),
      'timers after resume',
    );
    // Full duration again (D81): the role pick is over, so this is a turn step of at least 15 s.
    expect(t.deadlines[0]?.msLeft).toBeGreaterThan(14_000);
    await p.room.leave();
  });

  it('degraded storage: no new rooms or code joins, but a rejoin by matchId works', async () => {
    fresh();
    const a = await create(3);
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const token = (await until(() => last(a, 'joined'), 'joined')).seatToken;
    health.healthy = false;
    expect(
      await refused(
        new Client(ENDPOINT).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
      ),
    ).toBe('503');
    expect(
      await refused(
        new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
      ),
    ).toBe('503');
    const back = track(
      await new Client(ENDPOINT).joinById(a.room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: a.room.roomId,
        seatToken: token,
      }),
    );
    await until(() => last(back, 'lobby'), 'lobby on rejoin');
    health.healthy = true;
    await back.room.leave();
  });

  it('a store that cannot write the new room refuses it with 503', async () => {
    fresh();
    store.mode = 'fail';
    expect(
      await refused(
        new Client(ENDPOINT).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
      ),
    ).toBe('503');
  });
});
