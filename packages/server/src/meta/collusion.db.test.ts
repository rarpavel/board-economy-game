/** Issue #830, spec §25 З690 on Postgres: which pairs are judged, and that nothing is written. */
import { randomUUID } from 'node:crypto';
import { createExploiterBot, createGiver, createTaker, runMatch } from '@rollisle/bots';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { matches, matchSeats } from '../db/schema.ts';
import { seededRng } from '../rng.test-util.ts';
import { judgePairs, type JudgedPair } from './collusion-store.ts';

const MACHINE = 'm-collusion';
const MATCHES = 8;
let h: DbHandle;
const stored: string[] = [];

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.db.delete(matches).where(inArray(matches.id, stored));
  await h.close();
});

/** Seats 0 and 1 play together against 2 and 3. */
async function store(users: readonly (string | null)[], seed: number, end: Date): Promise<string> {
  const run = runMatch(
    {
      players: 4,
      limitMin: 40,
      bots: [
        createTaker(1, { priceBp: 6700, maxDeals: 9 }),
        createGiver(0, {
          partnerPriceBp: 0,
          otherPriceBp: null,
          thirdExtraBp: 0,
          groupExtraBp: 0,
          refusesOthers: true,
          bids: 'never',
          idle: true,
          waryOfLeader: false,
          keepsThird: false,
          moodPct: 100,
          surrendersFrom: null,
        }),
        createExploiterBot(),
        createExploiterBot(),
      ],
      table: { humans: [0, 1, 2, 3], newcomers: [] },
    },
    seededRng(seed),
  );
  const id = randomUUID();
  stored.push(id);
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
    users.map((userId, seat) => ({
      seat,
      userId,
      tokenHash: null,
      botLevel: userId === null ? 'medium' : null,
    })),
    new Date(end.getTime() - 45 * 60_000),
  );
  const journal = run.journal.map((action) => ({ seq: action.seq, actor: action.by, action }));
  const written = await appendActions(h.db, id, MACHINE, 0, journal, {
    seq: run.state.seq,
    state: run.state,
    room: { v: 1 },
  });
  expect(written.ok).toBe(true);
  expect(await finishMatch(h.db, id, MACHINE, 'finished', end)).toBe(true);
  return id;
}

const pairOf = (pairs: readonly JudgedPair[], a: string, b: string): JudgedPair | undefined =>
  pairs.find((p) => p.users.includes(a) && p.users.includes(b));

describe('judgePairs', () => {
  it('judges people who met often enough, over the matches of the period', async () => {
    // A day of its own: the test database keeps the rows of other tests.
    const since = new Date(Date.now() + 86_400_000 * 365);
    const day = (n: number): Date => new Date(since.getTime() + n * 60_000);
    const [taker, giver, early] = [randomUUID(), randomUUID(), randomUUID()];
    const ids: string[] = [];
    for (let i = 0; i < MATCHES; i++)
      ids.push(await store([taker, giver, randomUUID(), randomUUID()], 100 + i, day(i + 1)));
    // Before the period, with bots only, and too rare to judge.
    await store([taker, giver, randomUUID(), randomUUID()], 200, day(-1));
    await store([taker, giver, null, null], 201, day(20));
    await store([taker, early, randomUUID(), randomUUID()], 202, day(21));

    // Postgres refuses any write in this transaction.
    const report = await h.db.transaction((tx) => judgePairs(tx, since, 5), {
      accessMode: 'read only',
    });

    const found = pairOf(report.pairs, taker, giver);
    expect(found?.matchIds).toEqual(ids);
    expect(found?.verdict).toMatchObject({ matches: MATCHES, suspicious: true, othersGot: 0 });
    expect(pairOf(report.pairs, taker, early)).toBeUndefined();
    expect(report.unreadable).toEqual([]);

    const judged = async (): Promise<JudgedPair | undefined> =>
      pairOf((await judgePairs(h.db, since, 5)).pairs, taker, giver);
    const nothing = { given: 0, partnerAsked: 0, suspicious: false };
    const seats = inArray(matchSeats.matchId, ids);
    // The giver left at once each time: a substitute played on, so the seat says nothing about the person.
    await h.db.update(matchSeats).set({ leftSeq: 1 }).where(seats);
    expect((await judged())?.verdict).toMatchObject(nothing);
    // The giver took the seat from a bot after the whole match: the same.
    await h.db.update(matchSeats).set({ leftSeq: null, joinedSeq: 1_000_000 }).where(seats);
    expect((await judged())?.verdict).toMatchObject(nothing);
    await h.db.update(matchSeats).set({ joinedSeq: 1 }).where(seats);
    expect((await judged())?.verdict).toEqual(found?.verdict);

    // Matches of another engine version are named, not judged; too few are left for a verdict.
    const old = ids.slice(0, 4);
    await h.db.update(matches).set({ engineVersion: '0.0.1' }).where(inArray(matches.id, old));
    const partly = await judgePairs(h.db, since, 5);
    expect(partly.unreadable).toEqual(old.map((matchId) => ({ matchId, why: 'engine 0.0.1' })));
    expect(pairOf(partly.pairs, taker, giver)).toBeUndefined();
  });
});
