/**
 * Spec §25 З7 on Postgres: two linked accounts on one network (other browsers) make a league match when they were
 * friends before the start; the results keep the home mark and, without the friendship, the reason.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { friendships, matchResults, users } from '../db/schema.ts';
import { leaguePointsOfMatch } from './league-store.ts';
import { playOut } from '../play-out.test-util.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-device-home';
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

/** A finished 45-minute match of two accounts (seats 0, 1) and two bots; returns its id after the meta job. */
async function played(
  deviceA: string | null,
  deviceB: string | null,
  friendsSince: Date | null,
): Promise<string> {
  const [a, b] = [await account(), await account()];
  if (friendsSince !== null) {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    await h.db.insert(friendships).values({ userLo: lo, userHi: hi, since: friendsSince });
  }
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
      { seat: 0, userId: a, tokenHash: null, botLevel: null, deviceHash: deviceA },
      { seat: 1, userId: b, tokenHash: null, botLevel: null, deviceHash: deviceB },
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
  await finishMatch(h.db, id, MACHINE, 'finished', new Date());
  expect(await runNextMetaJob(h.db)).toBe(id);
  return id;
}

const results = (id: string) =>
  h.db.select().from(matchResults).where(eq(matchResults.matchId, id));

describe('league from one network between friends (З7)', () => {
  it('friends before the start: both get points, the results are marked home', async () => {
    const id = await played('ua1.net', 'ua2.net', new Date(Date.now() - 86_400_000));
    const rows = (await results(id)).filter((r) => r.userId !== null);
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.leagueEligible).toBe(true);
      expect(r.leaguePoints).toBeGreaterThanOrEqual(1);
      expect((r.xpBreakdown as { home?: boolean }).home).toBe(true);
    }
  });

  it('not friends, or friends only after the start: no points, and the reason «device»', async () => {
    for (const since of [null, new Date(Date.now() + 86_400_000)]) {
      const id = await played('ua1.net', 'ua2.net', since);
      const humans = (await results(id)).filter((r) => r.userId !== null);
      expect(humans.every((r) => !r.leagueEligible && r.leaguePoints === null)).toBe(true);
      const points = await leaguePointsOfMatch(h.db, id);
      const human = new Set(humans.map((r) => r.seat));
      expect(points?.filter((p) => human.has(p.seat)).map((p) => p.skip)).toEqual([
        'device',
        'device',
      ]);
    }
  });

  it('bots have no reason', async () => {
    const id = await played('ua1.net', 'ua2.other', null);
    const points = await leaguePointsOfMatch(h.db, id);
    expect(points?.filter((p) => p.seat >= 2).every((p) => p.skip === undefined)).toBe(true);
  });
});
