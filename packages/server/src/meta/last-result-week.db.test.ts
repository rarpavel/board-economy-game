/**
 * Retention audit r2 M4 (З261) on Postgres: the hub hears of a match up to 30 days later, and a match whose clock
 * stopped under the D243 threshold is marked `short` (XP came, no win, goals or achievements).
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
import { runNextMetaJob } from './worker.ts';
import { LAST_RESULT_MAX_AGE_MS, lastResultOf } from './last-result.ts';

const MACHINE = 'm-last-result-r2';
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

/** A finished match of two accounts (seats 0, 1) and two bots; returns its id after the meta job. */
async function played(clockMs: number): Promise<{ id: string; a: string; b: string }> {
  const [a, b] = [await account(), await account()];
  const m = playOut(31);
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
      { seat: 1, userId: b, tokenHash: null, botLevel: null, deviceHash: 'ua2.b' },
      { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    new Date(),
  );
  await appendActions(h.db, id, MACHINE, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', new Date());
  expect(await runNextMetaJob(h.db)).toBe(id);
  return { id, a, b };
}

describe('last result a week later (r2 M4)', () => {
  it('a week-old match is still news; a full match is not short', async () => {
    const { id, a } = await played(45 * 60_000);
    const week = new Date(Date.now() + 7 * 86_400_000);
    const last = await lastResultOf(h.db, a, week);
    expect(last?.matchId).toBe(id);
    expect(last?.short).toBe(false);
    expect(LAST_RESULT_MAX_AGE_MS).toBe(30 * 86_400_000);
  });

  it('a match under 10 minutes of clock gives XP but is short', async () => {
    const { id, a } = await played(5 * 60_000);
    const last = await lastResultOf(h.db, a, new Date());
    expect(last?.matchId).toBe(id);
    expect(last?.xp).toBeGreaterThan(0);
    expect(last?.short).toBe(true);
  });
});
