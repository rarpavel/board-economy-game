/**
 * Retention audit r3 M1 (З269) on Postgres: a match that gave no XP because a bot played over half of the player's
 * turns says so to the hub card and the results; a match left with «Вийти» stays silent.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { matchResults } from '../db/schema.ts';
import { lastResultOf } from './last-result.ts';
import { leaguePointsOfMatch } from './league-store.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-xp-by-bot-r3';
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

/** Rewrites seat 0's result as the meta job writes a zero (xp.ts `zero`). */
async function zeroOf(id: string, why: string): Promise<void> {
  await h.db
    .update(matchResults)
    .set({
      xp: 0,
      xpBreakdown: { base: 0, place: 0, friend: 0, multiplierBp: 0, zero: why },
      countedProgress: false,
    })
    .where(and(eq(matchResults.matchId, id), eq(matchResults.seat, 0)));
}

describe('0 XP because a bot played (r3 M1)', () => {
  it.each(['substituted', 'ownTurns'])('`%s` is news with the reason', async (why) => {
    const { id, a } = await played(45 * 60_000);
    await zeroOf(id, why);
    const last = await lastResultOf(h.db, a, new Date());
    expect(last?.matchId).toBe(id);
    expect(last?.xp).toBe(0);
    expect(last?.byBot).toBe(true);
    const seats = await leaguePointsOfMatch(h.db, id);
    expect(seats?.find((s) => s.seat === 0)?.byBot).toBe(true);
    expect(seats?.find((s) => s.seat === 1)?.byBot).toBeUndefined();
  });

  it('a match left with «Вийти» carries no reason', async () => {
    const { id, a } = await played(45 * 60_000);
    await zeroOf(id, 'leave');
    expect((await lastResultOf(h.db, a, new Date()))?.byBot).toBe(false);
    expect((await leaguePointsOfMatch(h.db, id))?.find((s) => s.seat === 0)?.byBot).toBeUndefined();
  });
});
