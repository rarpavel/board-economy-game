/**
 * #64 on Postgres, in one process: a server is shut down (SIGTERM path, fake exit), a new server boots, restores
 * the match before it listens, and the client rejoins by matchId with its seat token.
 */
import { randomUUID } from 'node:crypto';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { project } from '@rollisle/engine';
import { PROTOCOL_VERSION, SERVER_MOVING_CLOSE_CODE, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { appendActions, createMatch, loadForRecovery, startMatch } from './db/matches-repo.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { dealStart, matchSetup } from './deal.ts';
import { Match, replay } from './match.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth } from './persistence.ts';
import { restoreMatches, resetShutdownForTests, shutdown } from './recovery.ts';
import { roomSnapshot } from './room-snapshot.ts';
import { seededRng } from './rng.test-util.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const MACHINE = `m-recovery-${process.pid}`;
let h: DbHandle;
let port = 29_000 + (process.pid % 500);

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

/** A fresh server process (as far as this module can make one) on a new port. */
async function boot(): Promise<{
  server: Server;
  endpoint: string;
  restored: string[];
  ms: number;
}> {
  resetShutdownForTests();
  const store = new PgMatchStore(h.db, MACHINE, 'test');
  MatchRoom.persistence = { store, health: new StorageHealth() };
  const server = createGameServer();
  const report = await restoreMatches(h.db, MACHINE);
  port += 1;
  await server.listen(port);
  return { server, endpoint: `http://127.0.0.1:${port}`, restored: report.restored, ms: report.ms };
}

interface Player {
  readonly room: Room;
  readonly inbox: ServerMessage[];
  readonly closed: Promise<number>;
}

function track(room: Room): Player {
  const inbox: ServerMessage[] = [];
  for (const t of [
    'joined',
    'lobby',
    'welcome',
    'state',
    'timers',
    'events',
    'notice',
    'accepted',
    'rejected',
  ]) {
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  }
  room.reconnection.enabled = false;
  const closed = new Promise<number>((r) => room.onLeave.once((code: number) => r(code)));
  return { room, inbox, closed };
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 500; i++) {
    const v = get();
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

describe('match recovery (#64)', () => {
  it('SIGTERM hands the match over; the next server restores it before listening; the client rejoins', async () => {
    const a1 = await boot();
    const a = track(
      await new Client(a1.endpoint).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 2,
      }),
    );
    const token = (await until(() => last(a, 'joined'), 'joined')).seatToken;
    a.room.send('host', { type: 'start' });
    const seat = (await until(() => last(a, 'welcome'), 'welcome')).seat;
    const st = (await until(() => last(a, 'state'), 'state')).state;
    const role = seat === null ? undefined : st.rolePick?.offers[seat]?.[0];
    if (seat === null || role === undefined) throw new Error('no seat');
    const pick = {
      clientActionId: randomUUID(),
      seatId: seat,
      action: { type: 'PICK_ROLE', role },
    };
    a.room.send('action', pick);
    const accepted = await until(() => last(a, 'accepted'), 'accepted');
    const matchId = a.room.roomId;

    let exited: number | null = null;
    await shutdown(a1.server, { db: h.db, machineId: MACHINE, exit: (c) => void (exited = c) });
    expect(exited).toBe(0);
    expect(await a.closed).toBe(SERVER_MOVING_CLOSE_CODE);
    expect(a.inbox.some((m) => m.type === 'notice' && m.notice.kind === 'serverMoving')).toBe(true);
    const stored = await loadForRecovery(h.db, matchId);
    if (stored === null) throw new Error('not stored');
    expect(stored.match.leaseUntil.getTime()).toBeLessThanOrEqual(Date.now());
    expect(stored.match.lastSeq).toBe(accepted.seq);
    expect(stored.snapshot?.seq).toBe(accepted.seq);

    // A client cannot ask for a restore.
    const a2 = await boot();
    expect(a2.restored).toContain(matchId);
    const forged = await new Client(a2.endpoint).create(MATCH_ROOM, { restore: randomUUID() }).then(
      () => 'created',
      (e: unknown) => String((e as { code?: unknown }).code),
    );
    expect(forged).not.toBe('created');

    const b = track(
      await new Client(a2.endpoint).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        seatToken: token,
      }),
    );
    expect((await until(() => last(b, 'welcome'), 'welcome after restart')).seat).toBe(seat);
    const state = (await until(() => last(b, 'state'), 'state after restart')).state;
    const journal = (await loadForRecovery(h.db, matchId))?.journal ?? [];
    expect(state).toEqual(project(replay(journal), { kind: 'seat', seat: seat as 0 }));
    expect(state.seq).toBe(accepted.seq);

    // The same client action id again gets the earlier answer and is not applied twice.
    const before = journal.length;
    b.room.send('action', pick);
    const again = await until(
      () =>
        last(b, 'accepted')?.clientActionId === pick.clientActionId
          ? last(b, 'accepted')
          : undefined,
      'repeat answered',
    );
    expect(again.seq).toBe(accepted.seq);
    expect((await loadForRecovery(h.db, matchId))?.journal.length).toBe(before);

    // Decision timers start with their full duration after the restart (D81).
    const t = await until(
      () => (last(b, 'timers')?.deadlines.length === 1 ? last(b, 'timers') : undefined),
      'timers',
    );
    expect(t.deadlines[0]?.msLeft).toBeGreaterThan(5_000);
    await b.room.leave();
    await shutdown(a2.server, { db: h.db, machineId: MACHINE, exit: () => undefined });
  });

  it('a match of another engine version is abandoned at boot, not restored', async () => {
    const id = randomUUID();
    await createMatch(h.db, {
      id,
      code: null,
      seats: 2,
      settings: { protocolVersion: PROTOCOL_VERSION, seats: 2 },
      ownerMachine: MACHINE,
      leaseUntil: new Date(),
      engineVersion: '0.0.1',
      serverBuild: 'old',
      protocolVersion: PROTOCOL_VERSION,
    });
    await startMatch(h.db, id, [], new Date());
    const s = await boot();
    expect(s.restored).not.toContain(id);
    expect((await loadForRecovery(h.db, id))?.match.status).toBe('abandoned');
    await shutdown(s.server, { db: h.db, machineId: MACHINE, exit: () => undefined });
  });

  it('boots with 200 live matches and restores them all before listening', async () => {
    const rng = seededRng(64);
    const m = Match.start(dealStart(matchSetup(2), ['human-0', 'bot-0'], rng), rng);
    const journal = m.journal;
    const ids: string[] = [];
    for (let i = 0; i < 200; i++) {
      const id = randomUUID();
      ids.push(id);
      await createMatch(h.db, {
        id,
        code: null,
        seats: 2,
        settings: { protocolVersion: PROTOCOL_VERSION, seats: 2 },
        ownerMachine: MACHINE,
        leaseUntil: new Date(),
        engineVersion: (await import('@rollisle/engine')).ENGINE_VERSION,
        serverBuild: 'test',
        protocolVersion: PROTOCOL_VERSION,
      });
      await startMatch(
        h.db,
        id,
        [
          { seat: 0, userId: null, tokenHash: 'x', botLevel: null },
          { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
        ],
        new Date(),
      );
      await appendActions(h.db, id, MACHINE, 0, journal, {
        seq: m.state.seq,
        state: m.state,
        room: roomSnapshot({
          clockMs: 0,
          auctionsSeen: 0,
          trades: [],
          turnCharge: { turnId: -1, ms: 0 },
        }),
      });
    }
    const s = await boot();
    for (const id of ids) expect(s.restored).toContain(id);
    for (const id of ids.slice(0, 5)) expect(matchMaker.getLocalRoomById(id)).toBeDefined();
    console.log(`#64 boot: restored ${s.restored.length} matches in ${s.ms} ms`);
    expect(s.ms).toBeLessThan(5000 * 3);
    await shutdown(s.server, { db: h.db, machineId: MACHINE, exit: () => undefined });
  });
});
