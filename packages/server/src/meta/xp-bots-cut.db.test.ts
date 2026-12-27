/**
 * Retention audit r3 L7 (spec §25 З443) on Postgres: the day's 4th bots-only match of a player is marked `botsCut`
 * by the meta job, and the last result says so; the first three are not.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { lastResultOf } from './last-result.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-xp-bots-cut-r3';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function account(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: false,
  });
  return id;
}

/** A finished match of one account (seat 0) and three bots, finished at `at`; returns its id after the meta job. */
async function solo(a: string, at: Date, seed: number): Promise<string> {
  const m = playOut(seed);
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 4,
    settings: { seats: 4, limitMin: 40 },
    ownerMachine: MACHINE,
    leaseUntil: new Date(Date.now() + 60_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
  });
  await startMatch(
    h.db,
    id,
    [
      { seat: 0, userId: a, tokenHash: null, botLevel: null, deviceHash: 'ua1.a' },
      { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    at,
  );
  await appendActions(h.db, id, MACHINE, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', at);
  expect(await runNextMetaJob(h.db)).toBe(id);
  return id;
}

describe("XP ×0.6 of the day's 4th bots-only match (r3 L7)", () => {
  it('the first three are not cut, the fourth is, and the last result says so', async () => {
    const a = await account();
    const day = new Date();
    day.setUTCHours(10, 0, 0, 0);
    for (let i = 0; i < 3; i++) {
      const id = await solo(a, new Date(day.getTime() + i * 60_000), 31 + i);
      const last = await lastResultOf(h.db, a, new Date(day.getTime() + 3_600_000));
      expect(last?.matchId).toBe(id);
      expect(last?.botsCut).toBe(false);
    }
    const id = await solo(a, new Date(day.getTime() + 3 * 60_000), 34);
    const last = await lastResultOf(h.db, a, new Date(day.getTime() + 3_600_000));
    expect(last?.matchId).toBe(id);
    expect(last?.xp).toBeGreaterThan(0);
    expect(last?.botsCut).toBe(true);
  });
});
