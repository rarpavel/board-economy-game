/**
 * #111 part 3 (decision 5) on Postgres: two linked accounts on different devices make a league match; the same device
 * does not; the job clears the hashes once used.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, matchSeats, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { RULES } from '../retention/rules.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-device';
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
async function played(deviceA: string | null, deviceB: string | null): Promise<string> {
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
const seats = (id: string) => h.db.select().from(matchSeats).where(eq(matchSeats.matchId, id));

describe('league «different devices» (#111 decision 5)', () => {
  it('two devices: both accounts league-eligible with points; the hashes are cleared', async () => {
    const id = await played('dev-a', 'dev-b');
    const rows = await results(id);
    for (const seat of [0, 1]) {
      const r = rows.find((x) => x.seat === seat);
      expect(r?.leagueEligible).toBe(true);
      expect(r?.leaguePoints).toBeGreaterThanOrEqual(1);
    }
    expect((await seats(id)).every((s) => s.deviceHash === null)).toBe(true);
  });

  it('one device, or an unknown one: no league', async () => {
    for (const [a, b] of [
      ['dev-same', 'dev-same'],
      ['dev-a', null],
      // Another browser on the same network is not another device (the user agent is the client's to choose).
      ['ua1.net', 'ua2.net'],
    ] as const) {
      const id = await played(a, b);
      expect((await results(id)).every((r) => !r.leagueEligible && r.leaguePoints === null)).toBe(
        true,
      );
    }
  });
});

describe('retention oldDeviceHashes', () => {
  it('empties the hashes of a match whose job never ran, 30 days after its end', async () => {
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
        { seat: 0, userId: await account(), tokenHash: null, botLevel: null, deviceHash: 'x' },
        { seat: 1, userId: await account(), tokenHash: null, botLevel: null, deviceHash: 'y' },
      ],
      new Date(),
    );
    const end = new Date();
    await finishMatch(h.db, id, MACHINE, 'abandoned', end);
    const rule = RULES.find((r) => r.name === 'oldDeviceHashes');
    if (rule === undefined) throw new Error('no rule');
    const later = (days: number): Date => new Date(end.getTime() + days * 86_400_000);
    await rule.deleteBatch(h.db, later(29), 1000);
    expect((await seats(id)).map((s) => s.deviceHash).sort()).toEqual(['x', 'y']);
    expect(await rule.count(h.db, later(31))).toBeGreaterThanOrEqual(2);
    await rule.deleteBatch(h.db, later(31), 1000);
    expect((await seats(id)).every((s) => s.deviceHash === null)).toBe(true);
  });
});
