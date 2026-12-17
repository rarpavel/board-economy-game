/** #109 part 1 on Postgres: the delete registry keeps matches without the user; deleted accounts go after 7 days. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchSeats, matches, sessions, userProgress, users } from '../db/schema.ts';
import { RULES } from '../retention/rules.ts';
import { deleteUsersIn } from './delete.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(deletionAt: Date | null = null): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: 'p',
    deletionAt,
  });
  await h.db.insert(sessions).values({
    id,
    token: id,
    userId: id,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  await h.db.insert(userProgress).values({ userId: id, xpTotal: 5 });
  return id;
}

async function seatOf(userId: string): Promise<string> {
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: 'm',
    leaseUntil: new Date(),
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: 2,
    settings: {},
  });
  await h.db.insert(matchSeats).values({ matchId: id, seat: 0, userId });
  return id;
}

describe('delete registry', () => {
  it('nulls the seats, drops progress and sessions, keeps the match', async () => {
    const id = await user();
    const match = await seatOf(id);
    expect(await h.db.transaction((tx) => deleteUsersIn(tx, [id]))).toBe(1);
    expect(await h.db.select().from(users).where(eq(users.id, id))).toEqual([]);
    expect(await h.db.select().from(sessions).where(eq(sessions.userId, id))).toEqual([]);
    expect(await h.db.select().from(userProgress).where(eq(userProgress.userId, id))).toEqual([]);
    const seats = await h.db.select().from(matchSeats).where(eq(matchSeats.matchId, match));
    expect(seats.map((s) => s.userId)).toEqual([null]);
    expect(await h.db.select().from(matches).where(eq(matches.id, match))).toHaveLength(1);
  });
});

describe('retention rule deletedAccounts', () => {
  const rule = RULES.find((r) => r.name === 'deletedAccounts');
  it('deletes accounts past their deletion time and keeps the rest', async () => {
    if (rule === undefined) throw new Error('no rule');
    const due = await user(new Date(Date.now() - 1000));
    const match = await seatOf(due);
    const waiting = await user(new Date(Date.now() + 86_400_000));
    const normal = await user();
    expect(await rule.count(h.db, new Date())).toBeGreaterThanOrEqual(1);
    await rule.deleteBatch(h.db, new Date(), 1000);
    const left = async (id: string) =>
      (await h.db.select({ id: users.id }).from(users).where(eq(users.id, id))).length;
    expect([await left(due), await left(waiting), await left(normal)]).toEqual([0, 1, 1]);
    const seats = await h.db.select().from(matchSeats).where(eq(matchSeats.matchId, match));
    expect(seats.map((s) => s.userId)).toEqual([null]);
  });
});
