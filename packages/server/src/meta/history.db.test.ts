/**
 * Retention audit r2 M5 (З265) on Postgres: `historyOf` lists the player's last finished matches, newest first, with
 * place, XP and how many people played; none for a stranger.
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
import { playOut } from '../play-out.test-util.ts';
import { runNextMetaJob } from './worker.ts';
import { HISTORY_LIMIT, historyOf } from './history.ts';

const MACHINE = 'm-history';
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
): Promise<{ id: string; a: string; b: string }> {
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
  return { id, a, b };
}

const results = (id: string) =>
  h.db.select().from(matchResults).where(eq(matchResults.matchId, id));

describe('match history for «Профіль» (r2 M5)', () => {
  it('the latest match first, with place, XP and two people; none for a stranger', async () => {
    const { id, a } = await played('uh1.a', 'uh2.b', null);
    const mine = (await results(id)).find((r) => r.userId === a);
    const list = await historyOf(h.db, a);
    expect(list).toHaveLength(1);
    expect(list[0]?.matchId).toBe(id);
    expect(list[0]?.place).toBe(mine?.place);
    expect(list[0]?.xp).toBeGreaterThanOrEqual(mine?.xp ?? 0);
    expect(list[0]?.people).toBe(2);
    expect(Object.keys(list[0] ?? {}).sort()).toEqual([
      'finishedAt',
      'matchId',
      'people',
      'place',
      'xp',
    ]);
    expect(await historyOf(h.db, randomUUID())).toEqual([]);
    expect(HISTORY_LIMIT).toBe(5);
  });
});
