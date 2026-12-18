/** #115 on Postgres: the week by the viewer's zone, all time, guests, the summary card, the index, the job. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteUsersIn } from '../accounts/delete.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { friendships, leagueWeekSummaries, matchResults, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { leagueOf, summaryOf, summarySeen } from './league-store.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-league';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function user(timeZone = 'Europe/Kyiv', anonymous = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: anonymous,
    timeZone,
  });
  return id;
}

async function befriend(a: string, b: string): Promise<void> {
  await h.db.insert(friendships).values({ userLo: a < b ? a : b, userHi: a < b ? b : a });
}

/** One league result row of `userId` (a match row exists for the foreign key). */
async function result(
  userId: string,
  finishedAt: Date,
  points: number | null,
  win = false,
): Promise<void> {
  const matchId = randomUUID();
  await createMatch(h.db, {
    id: matchId,
    code: null,
    seats: 4,
    settings: { seats: 4, limitMin: 40 },
    ownerMachine: MACHINE,
    leaseUntil: new Date(Date.now() + 60_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
  });
  await h.db.insert(matchResults).values({
    matchId,
    seat: 0,
    userId,
    place: win ? 1 : 2,
    xp: 100,
    xpBreakdown: {},
    countedWin: win,
    countedProgress: true,
    leagueEligible: points !== null,
    leaguePoints: points,
    finishedAt,
    facts: {},
  });
}

const NOW = new Date('2027-03-10T12:00:00Z'); // Wednesday of 2027-W10

describe('«Тиждень» (decision 2)', () => {
  it('the viewer and their friends over the viewer’s week; guests see only their row', async () => {
    const me = await user();
    const friend = await user();
    const stranger = await user();
    await befriend(me, friend);
    await result(me, new Date('2027-03-08T10:00:00Z'), 3, true);
    await result(friend, new Date('2027-03-09T10:00:00Z'), 2);
    await result(friend, new Date('2027-03-09T11:00:00Z'), 2);
    await result(friend, new Date('2027-03-01T11:00:00Z'), 3); // last week
    await result(stranger, new Date('2027-03-09T10:00:00Z'), 3);
    await result(me, new Date('2027-03-09T12:00:00Z'), null); // no league place
    const week = await leagueOf(h.db, me, false, 'week', NOW);
    expect(week.rows.map((r) => [r.userId, r.points, r.wins, r.place, r.me])).toEqual([
      [friend, 4, 0, 1, false],
      [me, 3, 1, 2, true],
    ]);
    expect(week.resetsAt).toBe('2027-03-14T22:00:00.000Z'); // Monday 00:00 Kyiv (UTC+2)
    const guest = await user('Europe/Kyiv', true);
    const g = await leagueOf(h.db, guest, true, 'week', NOW);
    expect([g.rows.length, g.linkToCompete]).toEqual([1, true]);
  });

  it('a Sunday-night match lands in different weeks for a Kyiv and a Tokyo friend', async () => {
    const kyiv = await user('Europe/Kyiv');
    const tokyo = await user('Asia/Tokyo');
    await befriend(kyiv, tokyo);
    await result(kyiv, new Date('2027-03-07T21:30:00Z'), 3); // Sunday 23:30 Kyiv, Monday 06:30 Tokyo
    // Mid-week W10: the match is in Tokyo's W10 and in Kyiv's W09.
    const forKyiv = await leagueOf(h.db, kyiv, false, 'week', NOW);
    const forTokyo = await leagueOf(h.db, tokyo, false, 'week', NOW);
    expect(forKyiv.rows.find((r) => r.userId === kyiv)?.points).toBe(0);
    expect(forTokyo.rows.find((r) => r.userId === kyiv)?.points).toBe(3);
    const lastWeekKyiv = await leagueOf(
      h.db,
      kyiv,
      false,
      'week',
      new Date('2027-03-07T21:45:00Z'),
    );
    expect(lastWeekKyiv.rows.find((r) => r.userId === kyiv)?.points).toBe(3);
  });
});

describe('«Весь час» (decision 3)', () => {
  it('counts only league wins, with the league match count', async () => {
    const me = await user();
    await result(me, new Date('2027-01-05T10:00:00Z'), 3, true);
    await result(me, new Date('2027-02-05T10:00:00Z'), 1);
    await result(me, new Date('2027-02-06T10:00:00Z'), null, true); // a win outside the league
    const all = await leagueOf(h.db, me, false, 'all', NOW);
    expect(all.rows.map((r) => [r.wins, r.matches])).toEqual([[1, 2]]);
  });
});

describe('summary card (decision 5)', () => {
  it('top 3 see place and points, others the match count; once; none after an empty week', async () => {
    const me = await user();
    const f1 = await user();
    const f2 = await user();
    const f3 = await user();
    for (const f of [f1, f2, f3]) await befriend(me, f);
    for (const [u, p] of [
      [f1, 3],
      [f2, 3],
      [f3, 2],
      [me, 1],
    ] as const)
      await result(u, new Date('2027-03-02T10:00:00Z'), p);
    const monday = new Date('2027-03-08T08:00:00Z');
    expect(await summaryOf(h.db, me, monday)).toEqual({
      week: '2027-W09',
      top3: false,
      place: null,
      points: null,
      matches: 1,
    });
    expect(await summaryOf(h.db, f1, monday)).toMatchObject({ top3: true, place: 1, points: 3 });
    await summarySeen(h.db, me, '2027-W09', monday);
    expect(await summaryOf(h.db, me, monday)).toBeNull();
    // The following week had no league match.
    expect(await summaryOf(h.db, me, new Date('2027-03-15T08:00:00Z'))).toBeNull();
    await h.db.transaction((tx) => deleteUsersIn(tx, [me]));
    expect(
      await h.db.select().from(leagueWeekSummaries).where(eq(leagueWeekSummaries.userId, me)),
    ).toEqual([]);
  });
});

describe('query plan (decision 4)', () => {
  it('reads match_results by (user_id, finished_at)', async () => {
    const me = await user();
    const plan = await h.db.transaction(async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      return tx.execute<{ 'QUERY PLAN': string }>(sql`
        explain select league_points from match_results
        where user_id in (${me}) and finished_at >= ${NOW} and finished_at < ${NOW}`);
    });
    expect(plan.rows.map((r) => r['QUERY PLAN']).join('\n')).toContain(
      'match_results_user_finished',
    );
  });
});

describe('meta job (decision 1)', () => {
  it('copies the finish time; no device hashes yet, so no league points (fail closed)', async () => {
    const a = await user();
    const b = await user();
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
        { seat: 0, userId: a, tokenHash: null, botLevel: null },
        { seat: 1, userId: b, tokenHash: null, botLevel: null },
        { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
        { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
      ],
      new Date(),
    );
    await appendActions(h.db, id, MACHINE, 0, m.journal, {
      seq: m.state.seq,
      state: m.state,
      room: { v: 1, clockMs: 45 * 60_000 },
    });
    const end = new Date();
    await finishMatch(h.db, id, MACHINE, 'finished', end);
    expect(await runNextMetaJob(h.db)).toBe(id);
    const rows = await h.db.select().from(matchResults).where(eq(matchResults.matchId, id));
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.finishedAt?.getTime() === end.getTime())).toBe(true);
    expect(rows.every((r) => r.leaguePoints === null)).toBe(true);
  });
});
