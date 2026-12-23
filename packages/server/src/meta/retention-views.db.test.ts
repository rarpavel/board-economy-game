/**
 * Retention audit r1 H5 on Postgres: v_first_match_daily and v_returns_daily count every player from the game's own
 * tables (no consent needed for counts, like v_matches_daily), with day 0 = the first started match.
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

const MACHINE = 'm-retention-views';
const DAY = 86_400_000;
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

/** A 45-minute match of `user` and three bots started at `at`; finished (meta job run) or left in play. */
async function match(user: string, at: Date, finished: boolean): Promise<void> {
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
      { seat: 0, userId: user, tokenHash: null, botLevel: null },
      { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    at,
  );
  if (!finished) return;
  await appendActions(h.db, id, MACHINE, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', new Date(at.getTime() + 45 * 60_000));
  expect(await runNextMetaJob(h.db)).toBe(id);
}

interface Row extends Record<string, unknown> {
  day: string;
}
const row = async (view: string, day: string): Promise<Row | undefined> => {
  const r = await h.db.execute(sql`select * from ${sql.identifier(view)} where day = ${day}::date`);
  return (r.rows as Row[])[0];
};
/** The test database keeps rows of earlier runs: compare what this run added to a day's counts. */
async function grows(
  view: string,
  day: string,
  act: () => Promise<void>,
): Promise<Record<string, number>> {
  const num = (r: Row | undefined): Record<string, number> =>
    Object.fromEntries(
      Object.entries(r ?? {})
        .filter(([k]) => k !== 'day')
        .map(([k, v]) => [k, Number(v)]),
    );
  const before = num(await row(view, day));
  await act();
  const after = num(await row(view, day));
  return Object.fromEntries(Object.entries(after).map(([k, v]) => [k, v - (before[k] ?? 0)]));
}

describe('retention views from own tables (H5)', () => {
  it('first match: started and played to the end, by the day of the first match', async () => {
    const day0 = new Date('2003-03-03T10:00:00Z');
    const [a, b] = [await account(), await account()];
    const next = await row('v_first_match_daily', '2003-03-04');
    const added = await grows('v_first_match_daily', '2003-03-03', async () => {
      await match(a, day0, true);
      await match(b, day0, false);
      // A later match is not the first one.
      await match(a, new Date(day0.getTime() + DAY), true);
    });
    expect(added).toMatchObject({ started: 2, finished: 1 });
    expect(await row('v_first_match_daily', '2003-03-04')).toEqual(next);
  });

  it('returns: next day, within 7 days and 6–8 days after the first match', async () => {
    const day0 = new Date('2004-04-04T10:00:00Z');
    const [a, b, c] = [await account(), await account(), await account()];
    const added = await grows('v_returns_daily', '2004-04-04', async () => {
      for (const u of [a, b, c]) await match(u, day0, false);
      await match(a, new Date(day0.getTime() + DAY), false);
      await match(b, new Date(day0.getTime() + 8 * DAY), false);
    });
    expect(added).toMatchObject({
      players: 3,
      cohort_d1: 3,
      d1: 1,
      cohort_w1: 3,
      w1: 1,
      cohort_d7: 3,
      d7: 1,
    });
  });

  it('a cohort whose window has not ended yet is not counted', async () => {
    const now = new Date();
    const today = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 30),
    );
    const added = await grows('v_returns_daily', today.toISOString().slice(0, 10), async () => {
      await match(await account(), today, false);
    });
    expect(added).toMatchObject({ players: 1, cohort_d1: 0, cohort_w1: 0, cohort_d7: 0 });
  });
});
