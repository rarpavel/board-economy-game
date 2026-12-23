/**
 * Retention audit H3 on Postgres: `lastResultOf` answers the latest finished match of the player with its place and
 * the XP the meta job wrote; nothing for a stranger or once the match is older than 3 days.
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
import { LAST_RESULT_MAX_AGE_MS, lastResultOf } from './last-result.ts';

const MACHINE = 'm-last-result';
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

describe('last result for the hub (H3)', () => {
  it('the latest finished match of each player, with place and XP; none for a stranger', async () => {
    const { id, a, b } = await played('ua1.a', 'ua2.b', null);
    const rows = await results(id);
    for (const user of [a, b]) {
      const mine = rows.find((r) => r.userId === user);
      const last = await lastResultOf(h.db, user, new Date());
      expect(last?.matchId).toBe(id);
      expect(last?.place).toBe(mine?.place);
      expect(last?.xp).toBeGreaterThanOrEqual(mine?.xp ?? 0);
      expect(last?.xp).toBeGreaterThan(0);
    }
    expect(await lastResultOf(h.db, randomUUID(), new Date())).toBeNull();
  });

  it('nothing once the match is older than 3 days', async () => {
    const { a } = await played('ua1.a', 'ua2.b', null);
    const later = new Date(Date.now() + LAST_RESULT_MAX_AGE_MS + 60_000);
    expect(await lastResultOf(h.db, a, later)).toBeNull();
  });
});
