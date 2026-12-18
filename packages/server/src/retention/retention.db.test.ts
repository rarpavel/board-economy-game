/**
 * #122 on Postgres: every rule deletes what is past its term and keeps what is not; a match keeps its summary; the
 * lease lets one run at a time and once a day; failures in a row are counted; the dry run deletes nothing. Rows are
 * backdated and the runner uses the real clock, so the data of other DB test files is never past a term.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import {
  journal,
  matchResults,
  matchSeats,
  matches,
  metaJobs,
  retentionState,
  sessions,
  snapshots,
  userProgress,
  users,
  verifications,
} from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { RULES, type RetentionRule } from './rules.ts';
import { retentionDryRun, runRetention } from './runner.ts';

const MACHINE = 'm-retention';
const DAY = 24 * 60 * 60 * 1000;
const played = playOut(7);
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.db.delete(retentionState);
});

const ago = (ms: number): Date => new Date(Date.now() - ms);
const rule = (name: RetentionRule['name']): RetentionRule => {
  const r = RULES.find((x) => x.name === name);
  if (r === undefined) throw new Error(name);
  return r;
};

async function user(anonymous: boolean, createdAt: Date = new Date()): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: 'p',
    isAnonymous: anonymous,
    createdAt,
    updatedAt: createdAt,
  });
  return id;
}

/** A match with journal and snapshot, ended `endedAgo` ms ago; `summary` = meta job done and results written. */
async function endedMatch(
  endedAgo: number,
  opts: { status?: 'finished' | 'abandoned'; summary?: boolean; userId?: string | null } = {},
): Promise<string> {
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 2,
    settings: { seats: 2, limitMin: 40 },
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
      { seat: 0, userId: opts.userId ?? null, tokenHash: null, botLevel: null },
      { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    new Date(),
  );
  const entries = played.journal.slice(0, 5);
  const r = await appendActions(h.db, id, MACHINE, 0, entries, {
    seq: entries.length,
    state: played.state,
    room: { v: 1, clockMs: 0 },
  });
  expect(r.ok).toBe(true);
  const status = opts.status ?? 'finished';
  expect(await finishMatch(h.db, id, MACHINE, status, new Date())).toBe(true);
  const at = ago(endedAgo);
  await h.db.update(matches).set({ finishedAt: at, createdAt: at }).where(eq(matches.id, id));
  if (status === 'finished' && (opts.summary ?? true)) {
    await h.db.update(metaJobs).set({ status: 'done' }).where(eq(metaJobs.matchId, id));
    for (const seat of [0, 1]) {
      await h.db.insert(matchResults).values({
        matchId: id,
        seat,
        userId: seat === 0 ? (opts.userId ?? null) : null,
        place: seat + 1,
        xp: 0,
        xpBreakdown: {},
        countedWin: false,
        countedProgress: false,
        leagueEligible: false,
        facts: {},
      });
    }
  } else if (status === 'finished') {
    // The meta job has not run (or failed): the summary is not there yet.
    await h.db.update(metaJobs).set({ status: 'failed' }).where(eq(metaJobs.matchId, id));
  }
  return id;
}

const journalRows = async (id: string) =>
  (await h.db.select({ seq: journal.seq }).from(journal).where(eq(journal.matchId, id))).length;
const hasSnapshot = async (id: string) =>
  (await h.db.select().from(snapshots).where(eq(snapshots.matchId, id))).length === 1;
const exists = async (id: string) =>
  (await h.db.select({ id: users.id }).from(users).where(eq(users.id, id))).length === 1;

describe('matches: journal and snapshot 30 days, the summary stays', () => {
  it('a match ended 31 days ago loses journal and snapshot, keeps matches, seats and results', async () => {
    const old = await endedMatch(31 * DAY);
    const young = await endedMatch(29 * DAY);
    const abandoned = await endedMatch(31 * DAY, { status: 'abandoned' });
    const abandonedYoung = await endedMatch(29 * DAY, { status: 'abandoned' });
    expect(await runRetention(h.db)).not.toBeNull();

    expect(await journalRows(old)).toBe(0);
    expect(await hasSnapshot(old)).toBe(false);
    expect(await h.db.select().from(matches).where(eq(matches.id, old))).toHaveLength(1);
    expect(await h.db.select().from(matchSeats).where(eq(matchSeats.matchId, old))).toHaveLength(2);
    expect(
      await h.db.select().from(matchResults).where(eq(matchResults.matchId, old)),
    ).toHaveLength(2);

    expect(await journalRows(young)).toBe(5);
    expect(await hasSnapshot(young)).toBe(true);
    expect(await journalRows(abandoned)).toBe(0);
    expect(await hasSnapshot(abandoned)).toBe(false);
    expect(await journalRows(abandonedYoung)).toBe(5);
  });

  it('a finished match without its summary is not stripped and is reported as blocked', async () => {
    const waiting = await endedMatch(31 * DAY, { summary: false });
    const outcomes = await runRetention(h.db);
    expect(await journalRows(waiting)).toBe(5);
    expect(await hasSnapshot(waiting)).toBe(true);
    const j = outcomes?.find((o) => o.name === 'journal');
    expect(j?.blocked ?? 0).toBeGreaterThanOrEqual(1);
  });
});

describe('guests', () => {
  it('an 8-day-old guest without seats goes; one with a seat and a 6-day-old one stay', async () => {
    const stale = await user(true, ago(8 * DAY));
    const fresh = await user(true, ago(6 * DAY));
    const seated = await user(true, ago(8 * DAY));
    const member = await user(false, ago(400 * DAY));
    await endedMatch(DAY, { userId: seated });
    await runRetention(h.db);
    expect(await exists(stale)).toBe(false);
    expect(await exists(fresh)).toBe(true);
    expect(await exists(seated)).toBe(true);
    expect(await exists(member)).toBe(true);
  });

  it('a guest inactive 13 months goes with its seats and results nulled; an active one stays', async () => {
    const gone = await user(true, ago(14 * 31 * DAY));
    const match = await endedMatch(14 * 31 * DAY, { userId: gone });
    await h.db.insert(userProgress).values({ userId: gone, xpTotal: 10 });
    const recentPlayer = await user(true, ago(14 * 31 * DAY));
    await endedMatch(12 * 30 * DAY, { userId: recentPlayer });
    const active = await user(true, ago(14 * 31 * DAY));
    await endedMatch(14 * 31 * DAY, { userId: active });
    await h.db.insert(sessions).values({
      id: randomUUID(),
      token: randomUUID(),
      userId: active,
      expiresAt: new Date(Date.now() + DAY),
      updatedAt: ago(DAY),
    });
    await runRetention(h.db);

    expect(await exists(gone)).toBe(false);
    const seats = await h.db.select().from(matchSeats).where(eq(matchSeats.matchId, match));
    expect(seats.map((s) => s.userId)).toEqual([null, null]);
    const results = await h.db.select().from(matchResults).where(eq(matchResults.matchId, match));
    expect(results.map((r) => r.userId)).toEqual([null, null]);
    expect(await h.db.select().from(userProgress).where(eq(userProgress.userId, gone))).toEqual([]);
    expect(await exists(active)).toBe(true);
    expect(await exists(recentPlayer)).toBe(true);
  });
});

describe('expired sessions and codes: a day after expiry', () => {
  it('deletes rows expired over a day ago in batches of the given size', async () => {
    const owner = await user(false);
    const old = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of old) {
      await h.db.insert(verifications).values({
        id,
        identifier: `session-transfer:${id}`,
        value: '{}',
        expiresAt: ago(2 * DAY),
      });
      await h.db.insert(sessions).values({
        id,
        token: id,
        userId: owner,
        expiresAt: ago(2 * DAY),
      });
    }
    const recent = randomUUID();
    await h.db.insert(verifications).values({
      id: recent,
      identifier: 'x',
      value: '{}',
      expiresAt: ago(DAY / 2),
    });
    await h.db
      .insert(sessions)
      .values({ id: recent, token: recent, userId: owner, expiresAt: ago(DAY / 2) });

    expect(await rule('expiredVerifications').deleteBatch(h.db, new Date(), 2)).toBe(2);
    const outcomes = await runRetention(h.db, { batch: 2 });
    expect(outcomes?.find((o) => o.name === 'expiredSessions')?.done).toBe(true);

    const leftV = await h.db.select().from(verifications).where(inArray(verifications.id, old));
    const leftS = await h.db.select().from(sessions).where(inArray(sessions.id, old));
    expect([leftV.length, leftS.length]).toEqual([0, 0]);
    expect(
      await h.db.select().from(verifications).where(eq(verifications.id, recent)),
    ).toHaveLength(1);
    expect(await h.db.select().from(sessions).where(eq(sessions.id, recent))).toHaveLength(1);
  });
});

describe('runner', () => {
  const slow: RetentionRule = {
    name: 'journal',
    count: () => Promise.resolve(0),
    deleteBatch: () => new Promise((resolve) => setTimeout(() => resolve(0), 200)),
  };

  it('one run at a time, and once a day', async () => {
    const [a, b] = await Promise.all([
      runRetention(h.db, { rules: [slow] }),
      runRetention(h.db, { rules: [slow] }),
    ]);
    expect([a, b].filter((x) => x !== null)).toHaveLength(1);
    expect(await runRetention(h.db, { rules: [slow] })).toBeNull();
    const tomorrow = new Date(Date.now() + DAY);
    expect(await runRetention(h.db, { rules: [slow], clock: () => tomorrow })).not.toBeNull();
  });

  it('counts failures in a row per rule and resets them on success', async () => {
    let fail = true;
    const flaky: RetentionRule = {
      name: 'snapshots',
      count: () => Promise.resolve(0),
      deleteBatch: () => (fail ? Promise.reject(new Error('boom')) : Promise.resolve(0)),
    };
    const failures = async () =>
      (await h.db.select().from(retentionState).where(eq(retentionState.name, 'snapshots')))[0]
        ?.failures;
    let t = Date.now();
    const run = async () => {
      const now = new Date(t);
      t += DAY;
      return runRetention(h.db, { rules: [flaky], clock: () => now });
    };
    const first = await run();
    expect(first?.[0]?.error).toBe('boom');
    expect(await failures()).toBe(1);
    await run();
    expect(await failures()).toBe(2);
    fail = false;
    await run();
    expect(await failures()).toBe(0);
  });

  it('stops at the time budget and leaves the rest for the next run', async () => {
    let t = Date.now();
    const clock = () => new Date((t += 1000));
    let calls = 0;
    const endless: RetentionRule = {
      name: 'journal',
      count: () => Promise.resolve(0),
      deleteBatch: (_db, _now, limit) => {
        calls += 1;
        return Promise.resolve(limit);
      },
    };
    const out = await runRetention(h.db, {
      rules: [endless, rule('expiredSessions')],
      clock,
      budgetMs: 5000,
    });
    expect(out?.[0]).toMatchObject({ name: 'journal', done: false });
    expect(out?.[1]).toMatchObject({ name: 'expiredSessions', deleted: 0, done: false });
    expect(calls).toBeLessThan(6);
  });

  it('the dry run counts and deletes nothing', async () => {
    const old = await endedMatch(31 * DAY);
    const stale = await user(true, ago(8 * DAY));
    const counts = await retentionDryRun(h.db);
    const by = Object.fromEntries(counts.map((c) => [c.name, c.count]));
    expect(by['journal']).toBeGreaterThanOrEqual(5);
    expect(by['snapshots']).toBeGreaterThanOrEqual(1);
    expect(by['guestsWithoutMatches']).toBeGreaterThanOrEqual(1);
    expect(await journalRows(old)).toBe(5);
    expect(await exists(stale)).toBe(true);
    expect(await h.db.select().from(retentionState)).toEqual([]);
  });
});
