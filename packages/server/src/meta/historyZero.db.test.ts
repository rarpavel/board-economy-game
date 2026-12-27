/**
 * Retention audit r3 (З423) on Postgres, after r2 M5 (З265): `historyOf` lists the player's last finished matches, newest first, with
 * place, XP and how many people played; none for a stranger.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { friendships, matchResults, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { runNextMetaJob } from './worker.ts';
import { historyOf } from './history.ts';

const MACHINE = 'm-history-zero';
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

describe('a zero in the history says why (З423)', () => {
  it('«byBot» when a bot played most of the turns, nothing for another zero', async () => {
    const { id, a, b } = await played('uz1.a', 'uz2.b', null);
    await h.db
      .update(matchResults)
      .set({
        xp: 0,
        xpBreakdown: { base: 0, place: 0, friend: 0, multiplierBp: 0, zero: 'ownTurns' },
      })
      .where(and(eq(matchResults.matchId, id), eq(matchResults.userId, a)));
    await h.db
      .update(matchResults)
      .set({ xp: 0, xpBreakdown: { base: 0, place: 0, friend: 0, multiplierBp: 0, zero: null } })
      .where(and(eq(matchResults.matchId, id), eq(matchResults.userId, b)));
    expect((await historyOf(h.db, a))[0]?.zero).toBe('byBot');
    const other = (await historyOf(h.db, b))[0];
    expect(other?.xp).toBe(0);
    expect(other !== undefined && 'zero' in other).toBe(false);
  });
});
