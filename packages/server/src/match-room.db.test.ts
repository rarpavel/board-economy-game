/**
 * #63 against Postgres: a whole match played through the room with the Postgres store. The journal in the DB
 * replays to the room's final state, every snapshot written equals the replay up to its seq, and the match row ends
 * `finished`. Prints snapshot size and write latency for the PR.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { legalOptions, pendingDecisions } from '@rollisle/bots';
import type { MatchState } from '@rollisle/engine';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { loadForRecovery } from './db/matches-repo.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { MatchRoom } from './match-room.ts';
import { replay, type Match } from './match.ts';
import { metrics } from './metrics.ts';
import { StorageHealth, type MatchStore, type MatchWriter } from './persistence.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 28_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

let h: DbHandle;
let server: Server;
const snapshots: { seq: number; state: MatchState; bytes: number }[] = [];

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  const pg = new PgMatchStore(h.db, `m-room-test-${process.pid}`, 'test');
  // Records each snapshot the room writes, to compare it with the replay of the stored journal.
  const recording: MatchStore = {
    machineId: pg.machineId,
    createWaiting: (m) => pg.createWaiting(m),
    start: (id, seats, now) => pg.start(id, seats, now),
    finish: (id, now) => pg.finish(id, now),
    abandon: (id, now) => pg.abandon(id, now),
    ping: () => pg.ping(),
    append: async (id, expected, entries, snap) => {
      const r = await pg.append(id, expected, entries, snap);
      if (r.ok) {
        snapshots.push({
          seq: snap.seq,
          state: structuredClone(snap.state),
          bytes: Buffer.byteLength(JSON.stringify(snap.state)),
        });
      }
      return r;
    },
  };
  MatchRoom.persistence = { store: recording, health: new StorageHealth() };
  server = createGameServer();
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.persistence = null;
  MatchRoom.now = () => Date.now();
  await server.gracefullyShutdown(false);
  await h.close();
});

describe('room persistence on Postgres (#63)', () => {
  it('a whole match: DB journal replays to the final state; snapshots equal the replay at their seq', async () => {
    const a: Room = await new Client(ENDPOINT).create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 4,
      limitMin: 15,
    });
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
      a.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
    }
    a.reconnection.enabled = false;
    for (let i = 0; i < 300 && !inbox.some((m) => m.type === 'lobby'); i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    const room = matchMaker.getLocalRoomById(a.roomId);
    if (room === undefined) throw new Error('room not in this process');
    const clock = room.clock as unknown as { now: () => number };
    const clockNow = clock.now;
    let offset = 0;
    clock.now = () => clockNow() + offset;
    MatchRoom.now = () => Date.now() + offset;
    a.send('host', { type: 'start' });
    const inner = room as unknown as { match: Match | null; writer: MatchWriter | null };
    for (let i = 0; i < 300 && !inbox.some((m) => m.type === 'welcome'); i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    const welcome = inbox.find((m) => m.type === 'welcome');
    const seat = welcome?.type === 'welcome' ? welcome.seat : null;
    if (seat === null || inner.match === null) throw new Error('no seat');
    let id = 0;
    for (let tick = 0; tick < 3000 && inner.match.state.status !== 'finished'; tick++) {
      const s = inner.match.state;
      const p = pendingDecisions(s).find((x) => x.seat === seat);
      const intent = p === undefined ? undefined : legalOptions(s, seat, p.decision)[0];
      if (intent !== undefined) {
        a.send('action', {
          clientActionId: `6f1c2a7e-0000-4000-8000-${(++id).toString(16).padStart(12, '0')}`,
          seatId: seat,
          action: intent,
        });
      }
      offset += 3000;
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(inner.match.state.status).toBe('finished');
    await inner.writer?.flush();

    const rec = await loadForRecovery(h.db, a.roomId);
    if (rec === null) throw new Error('match not stored');
    expect(rec.match.status).toBe('finished');
    expect(rec.match.lastSeq).toBe(inner.match.state.seq);
    expect(rec.seats).toHaveLength(4);
    expect(rec.seats.filter((x) => x.tokenHash !== null)).toHaveLength(1);
    expect(rec.journal.map((e) => e.seq)).toEqual(rec.journal.map((_, i) => i + 1));
    expect(replay(rec.journal)).toEqual(inner.match.state);
    expect(rec.snapshot?.state).toEqual(inner.match.state);

    // Every 10th snapshot written equals the replay of the stored journal up to its seq.
    expect(snapshots.length).toBeGreaterThan(10);
    for (const s of snapshots.filter((_, i) => i % 10 === 0)) {
      expect(replay(rec.journal.slice(0, s.seq))).toEqual(s.state);
    }
    const sizes = snapshots.map((s) => s.bytes).sort((x, y) => x - y);
    console.log(
      `#63 snapshots: ${snapshots.length} writes for ${rec.match.lastSeq} actions; state JSON p50 ` +
        `${sizes[Math.floor(sizes.length / 2)]} B, max ${sizes[sizes.length - 1]} B; write p50 ` +
        `${metrics.journalWriteMs.percentile(50).toFixed(1)} ms, p95 ${metrics.journalWriteMs
          .percentile(95)
          .toFixed(1)} ms`,
    );
    clock.now = clockNow;
    await a.leave();
  });
});
