/** #111 part 2 on Postgres: finishing a match queues a meta job; the worker writes results and XP once. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, metaJobs, userProgress, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { extractFacts } from './facts.ts';
import { META_MAX_ATTEMPTS, runNextMetaJob, type LevelUp } from './worker.ts';
import { matchXp } from './xp.ts';

const MACHINE = 'm-meta';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  // Jobs other DB test files left behind must not be picked up by this file's runs.
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function user(over: { anonymous?: boolean; finished?: number } = {}): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: 'p',
    isAnonymous: over.anonymous ?? false,
    finishedMatches: over.finished ?? 0,
  });
  return id;
}

/** A finished 4-seat match (2 humans) written through the repository, as the room does. */
async function finishedMatch(seed: number, u0: string, u1: string, clockMs: number) {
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
      { seat: 0, userId: u0, tokenHash: null, botLevel: null },
      { seat: 1, userId: u1, tokenHash: null, botLevel: null },
      { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    new Date(),
  );
  const r = await appendActions(h.db, id, MACHINE, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs },
  });
  expect(r.ok).toBe(true);
  expect(await finishMatch(h.db, id, MACHINE, 'finished', new Date())).toBe(true);
  return { id, m };
}

const progress = async (userId: string) =>
  (await h.db.select().from(userProgress).where(eq(userProgress.userId, userId)))[0];

describe('meta worker (#111 part 2)', () => {
  it('finishing writes a job with finishedBefore; the worker writes results and XP once', async () => {
    const u0 = await user({ finished: 0 });
    const u1 = await user({ finished: 7, anonymous: true });
    const { id, m } = await finishedMatch(31, u0, u1, 45 * 60_000);
    const [job] = await h.db.select().from(metaJobs).where(eq(metaJobs.matchId, id));
    expect(job?.status).toBe('pending');
    expect(job?.context).toEqual({ finishedBefore: { '0': 0, '1': 7 } });

    const ups: LevelUp[] = [];
    expect(await runNextMetaJob(h.db, new Date(), (u) => ups.push(u))).toBe(id);
    const rows = await h.db.select().from(matchResults).where(eq(matchResults.matchId, id));
    expect(rows).toHaveLength(4);
    expect(rows.filter((r) => r.userId === null)).toHaveLength(2);
    expect(rows.every((r) => r.leagueEligible === false)).toBe(true); // no device hashes yet: fail closed

    const expected = matchXp(
      extractFacts(m.journal, { left: [] }),
      {
        clockMs: 45 * 60_000,
        limitMin: 40,
        firstGame: false,
        trainingTempo: false,
        callFriend: false,
      },
      [
        {
          seat: 0,
          turnsSubstituted: 0,
          finishedBefore: 0,
          friendInMatch: false,
          joinedBotSeat: false,
          botsOnlyOrdinalToday: null,
          linked: true,
          deviceHash: null,
        },
        {
          seat: 1,
          turnsSubstituted: 0,
          finishedBefore: 7,
          friendInMatch: false,
          joinedBotSeat: false,
          botsOnlyOrdinalToday: null,
          linked: false,
          deviceHash: null,
        },
      ],
    );
    expect((await progress(u0))?.xpTotal).toBe(expected[0]?.xp);
    expect((await progress(u1))?.xpTotal).toBe(expected[1]?.xp);
    expect(expected[0]?.xp).toBeGreaterThanOrEqual(150); // first finished match
    expect(ups).toEqual([{ userId: u0, from: 1, to: 2 }]);
    const [done] = await h.db.select().from(metaJobs).where(eq(metaJobs.matchId, id));
    expect(done?.status).toBe('done');

    // A rerun (e.g. after a crash between commit and ack) adds nothing.
    await h.db.update(metaJobs).set({ status: 'pending' }).where(eq(metaJobs.matchId, id));
    expect(await runNextMetaJob(h.db)).toBe(id);
    expect((await progress(u0))?.xpTotal).toBe(expected[0]?.xp);
    expect(await h.db.select().from(matchResults).where(eq(matchResults.matchId, id))).toHaveLength(
      4,
    );
  });

  it('an abandoned match creates no job', async () => {
    const id = randomUUID();
    await createMatch(h.db, {
      id,
      code: null,
      seats: 2,
      settings: {},
      ownerMachine: MACHINE,
      leaseUntil: new Date(Date.now() + 60_000),
      engineVersion: ENGINE_VERSION,
      serverBuild: 'test',
      protocolVersion: PROTOCOL_VERSION,
    });
    expect(await finishMatch(h.db, id, MACHINE, 'abandoned', new Date())).toBe(true);
    expect(await h.db.select().from(metaJobs).where(eq(metaJobs.matchId, id))).toHaveLength(0);
  });

  it('a failing job backs off and is marked failed after the last attempt', async () => {
    const u0 = await user();
    const u1 = await user();
    const { id } = await finishedMatch(32, u0, u1, 45 * 60_000);
    // Make the job fail: the journal no longer ends the match.
    await h.db.execute(sql`delete from journal where match_id = ${id} and seq > 10`);
    let now = new Date();
    for (let i = 1; i <= META_MAX_ATTEMPTS; i++) {
      expect(await runNextMetaJob(h.db, now)).toBe(id);
      const [job] = await h.db.select().from(metaJobs).where(eq(metaJobs.matchId, id));
      expect(job?.attempts).toBe(i);
      expect(job?.status).toBe(i < META_MAX_ATTEMPTS ? 'pending' : 'failed');
      expect(job?.lastError).toContain('does not end a match');
      // Not due again before its backoff.
      expect(await runNextMetaJob(h.db, now)).toBeNull();
      now = new Date((job?.runAfter ?? now).getTime() + 1);
    }
    expect(await progress(u0)).toBeUndefined();
  });
});
