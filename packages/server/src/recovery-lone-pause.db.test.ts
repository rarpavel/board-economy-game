/**
 * Scenario audit r6 group 3 C-1 (spec §25 З401): a rollout while the last person at the table is away. The pause for
 * that person survives the handover: the next server restores the match paused, the friend's seat stays a person's,
 * and the return of either one resumes it.
 */
import { createServer } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { loadForRecovery } from './db/matches-repo.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth } from './persistence.ts';
import { restoreMatches, resetShutdownForTests, shutdown } from './recovery.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';
import { DISCONNECT_BUDGET_MS } from './substitutes.ts';

const MACHINE = `m-lone-pause-${process.pid}`;
const MIN = 60_000;
let h: DbHandle;

/** A port the OS has just given out (tech-lead audit r1 M1). */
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

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  // Live matches other DB test files left behind have expired leases: this boot would claim them too.
  await h.db.execute(
    `update matches set status = 'abandoned' where status in ('playing', 'paused')`,
  );
});
afterAll(async () => {
  MatchRoom.persistence = null;
  await h.close();
});

async function boot(): Promise<{ server: Server; endpoint: string; restored: string[] }> {
  resetShutdownForTests();
  const store = new PgMatchStore(h.db, MACHINE, 'test');
  MatchRoom.persistence = { store, health: new StorageHealth() };
  const server = createGameServer();
  const report = await restoreMatches(h.db, MACHINE);
  const port = await freePort();
  await server.listen(port);
  return { server, endpoint: `http://127.0.0.1:${port}`, restored: report.restored };
}

interface Player {
  readonly room: Room;
  readonly inbox: ServerMessage[];
}

function track(room: Room): Player {
  const inbox: ServerMessage[] = [];
  for (const t of ['joined', 'lobby', 'welcome', 'state', 'presence', 'timers', 'notice']) {
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  }
  room.reconnection.enabled = false;
  return { room, inbox };
}

async function until<T>(
  get: () => T | undefined | Promise<T | undefined>,
  what: string,
): Promise<T> {
  for (let i = 0; i < 500; i++) {
    const v = await get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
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

/** Room time moved ahead by a growing offset (kept over the restart): match timers and the room's Colyseus clock. */
let offset = 0;
const undo: (() => void)[] = [];
const patched = new WeakSet<object>();
function shift(roomId: string, ms: number): void {
  const room = matchMaker.getLocalRoomById(roomId);
  if (room === undefined) throw new Error('room not in this process');
  const clock = room.clock as unknown as { now: () => number };
  if (!patched.has(clock)) {
    patched.add(clock);
    const clockNow = clock.now;
    clock.now = () => clockNow() + offset;
    undo.push(() => {
      clock.now = clockNow;
    });
  }
  offset += ms;
  MatchRoom.now = () => Date.now() + offset;
}
afterEach(() => {
  for (const u of undo.splice(0)) u();
  offset = 0;
  MatchRoom.now = () => Date.now();
});

interface Internals {
  match: { state: { status: string } } | null;
  lonePause: { paused: boolean; pausedMs(now: number): number } | null;
  seatPresence: { loneHuman(): number | null; connected(seat: number): boolean } | null;
}
const internals = (id: string): Internals =>
  matchMaker.getLocalRoomById(id) as unknown as Internals;
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 200));

describe('the pause for the last person at the table over a rollout (З401)', () => {
  it('is restored paused, holds past 2 min, and the host back resumes it with the friend still a person', async () => {
    const s1 = await boot();
    const a = track(
      await new Client(s1.endpoint).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 3,
      }),
    );
    const joinedA = await until(() => last(a, 'joined'), 'joined A');
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = track(
      await new Client(s1.endpoint).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    const joinedB = await until(() => last(b, 'joined'), 'joined B');
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
    a.room.send('host', { type: 'start' });
    const seatA = (await until(() => last(a, 'welcome'), 'welcome A')).seat;
    const seatB = (await until(() => last(b, 'welcome'), 'welcome B')).seat;
    if (seatA === null || seatB === null) throw new Error('no seat');
    const matchId = joinedA.matchId;
    const room1 = internals(matchId);

    // The friend is away for good, then the host drops: the match stands.
    await b.room.leave(false);
    await until(
      () => (room1.seatPresence?.connected(seatB) === false ? true : undefined),
      'B down',
    );
    shift(matchId, DISCONNECT_BUDGET_MS + 1_000);
    await settle();
    expect(room1.seatPresence?.loneHuman()).toBe(seatA);
    await a.room.leave(false);
    await until(() => (room1.lonePause?.paused === true ? true : undefined), 'paused');
    await until(
      async () =>
        (await loadForRecovery(h.db, matchId))?.match.status === 'paused' ? true : undefined,
      'stored paused',
    );

    await shutdown(s1.server, { db: h.db, machineId: MACHINE, exit: () => undefined });
    const s2 = await boot();
    expect(s2.restored).toContain(matchId);
    const room2 = internals(matchId);
    expect(room2.lonePause?.paused).toBe(true);
    shift(matchId, 5 * MIN);
    await settle();
    expect(room2.match?.state.status).not.toBe('finished');
    // The pause counts on from before the rollout (toward its 30 min and the 60 min in all).
    expect(room2.lonePause?.pausedMs(MatchRoom.now())).toBeGreaterThanOrEqual(5 * MIN);

    const a2 = track(
      await new Client(s2.endpoint).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        seatToken: joinedA.seatToken,
      }),
    );
    expect((await until(() => last(a2, 'welcome'), 'welcome A after restart')).seat).toBe(seatA);
    await until(() => (room2.lonePause?.paused === false ? true : undefined), 'resumed');
    const b2 = track(
      await new Client(s2.endpoint).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        seatToken: joinedB.seatToken,
      }),
    );
    expect((await until(() => last(b2, 'welcome'), 'welcome B after restart')).seat).toBe(seatB);
    expect(room2.match?.state.status).not.toBe('finished');
    await a2.room.leave();
    await b2.room.leave();
    await shutdown(s2.server, { db: h.db, machineId: MACHINE, exit: () => undefined });
  });
});
