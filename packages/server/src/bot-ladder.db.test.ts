/**
 * #97/#98 against a real Postgres (`pnpm --filter @rollisle/server test:db`): the match row records the bots
 * version, and finishing a solo match with bots moves the human's ladder in the same transaction.
 */
import { randomUUID } from 'node:crypto';
import { BOTS_CONFIG_VERSION } from '@rollisle/bots';
import type { MatchState } from '@rollisle/engine';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { finishMatch, writeSnapshot, type SeatRow } from './db/matches-repo.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { matches, users } from './db/schema.ts';

let h: DbHandle;
const MACHINE = `m-${randomUUID()}`;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function newUser(level = 'easy', streak = 0, lock: string | null = null): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'guest',
    email: `${id}@guest.invalid`,
    nick: 'guest',
    botLevel: level,
    botLossStreak: streak,
    botLevelLock: lock,
  });
  return id;
}

async function ladderOf(id: string) {
  const r = await h.db
    .select({ level: users.botLevel, streak: users.botLossStreak, lock: users.botLevelLock })
    .from(users)
    .where(eq(users.id, id));
  return r[0];
}

/** A started match with these seats whose last snapshot is the final state with this ranking. */
async function finished(
  seats: readonly SeatRow[],
  ranking: number[],
  reason = 'time',
): Promise<string> {
  const store = new PgMatchStore(h.db, MACHINE, 'test');
  const id = randomUUID();
  await store.createWaiting({ id, code: null, seats: seats.length, settings: {} });
  await store.start(id, seats, new Date());
  const state = { status: 'finished', result: { reason, ranking } } as unknown as MatchState;
  expect(await writeSnapshot(h.db, id, MACHINE, { seq: 0, state, room: {} })).toBe(true);
  return id;
}

const human = (seat: number, userId: string): SeatRow => ({
  seat,
  userId,
  tokenHash: null,
  botLevel: null,
});
const bot = (seat: number): SeatRow => ({ seat, userId: null, tokenHash: null, botLevel: 'easy' });

describe('bot ladder and bots version in the DB (#97, #98)', () => {
  it('a new match row records BOTS_CONFIG_VERSION', async () => {
    const id = await finished([bot(0)], [0]);
    const r = await h.db.select({ v: matches.botsVersion }).from(matches).where(eq(matches.id, id));
    expect(r[0]?.v).toBe(BOTS_CONFIG_VERSION);
  });

  it('a solo win moves one step up, once; two losses move one step down', async () => {
    const u = await newUser();
    const win = await finished([human(0, u), bot(1), bot(2)], [0, 1, 2]);
    const store = new PgMatchStore(h.db, MACHINE, 'test');
    await store.finish(win, new Date());
    await store.finish(win, new Date());
    expect(await ladderOf(u)).toEqual({ level: 'intermediate', streak: 0, lock: null });
    for (const n of [1, 2]) {
      const loss = await finished([bot(0), human(1, u)], [0, 1]);
      await store.finish(loss, new Date());
      expect((await ladderOf(u))?.streak).toBe(n === 1 ? 1 : 0);
    }
    expect((await ladderOf(u))?.level).toBe('easy');
  });

  it('a lock stays while the earned level keeps moving', async () => {
    const u = await newUser('intermediate', 0, 'easy');
    const m = await finished([human(0, u), bot(1)], [0, 1]);
    await finishMatch(h.db, m, MACHINE, 'finished', new Date());
    expect(await ladderOf(u)).toEqual({ level: 'medium', streak: 0, lock: 'easy' });
  });

  it('not counted: two humans, the human left (noHumans), an abandoned match', async () => {
    const a = await newUser();
    const b = await newUser();
    const store = new PgMatchStore(h.db, MACHINE, 'test');
    await store.finish(await finished([human(0, a), human(1, b), bot(2)], [0, 1, 2]), new Date());
    await store.finish(await finished([human(0, a), bot(1)], [0, 1], 'noHumans'), new Date());
    const left = await finished([human(0, a), bot(1)], [0, 1]);
    await finishMatch(h.db, left, MACHINE, 'abandoned', new Date());
    expect(await ladderOf(a)).toEqual({ level: 'easy', streak: 0, lock: null });
    expect(await ladderOf(b)).toEqual({ level: 'easy', streak: 0, lock: null });
  });

  it('the DB refuses an unknown level', async () => {
    await expect(newUser('hard')).rejects.toThrow();
    await expect(h.db.execute(sql`select 1`)).resolves.toBeDefined();
  });
});
