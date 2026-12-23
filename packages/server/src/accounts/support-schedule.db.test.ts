/**
 * Safety audit r2 H2 (D337) on Postgres: a deletion asked by email is scheduled as in the game (7 days, sessions
 * end, the player can still cancel), not done at once; the daily run deletes it after the 7 days.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchSeats, matches, sessions, users } from '../db/schema.ts';
import { scheduleDeletion } from './support.ts';

const NOW = new Date('2027-04-03T10:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(isAnonymous = false): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p', isAnonymous });
  await h.db.insert(sessions).values({
    id: randomUUID(),
    token: randomUUID(),
    userId: id,
    expiresAt: new Date(NOW.getTime() + DAY),
  });
  return id;
}

it('schedules in 7 days and ends the sessions; the player row stays', async () => {
  const me = await user();
  expect(await scheduleDeletion(h.db, me, NOW)).toEqual({
    scheduled: new Date(NOW.getTime() + 7 * DAY),
  });
  const [row] = await h.db.select().from(users).where(eq(users.id, me));
  expect(row?.deletionAt).toEqual(new Date(NOW.getTime() + 7 * DAY));
  expect(await h.db.select().from(sessions).where(eq(sessions.userId, me))).toEqual([]);
});

it('a second request keeps the first date; an unknown id is missing', async () => {
  const me = await user();
  await scheduleDeletion(h.db, me, NOW);
  expect(await scheduleDeletion(h.db, me, new Date(NOW.getTime() + 3 * DAY))).toEqual({
    scheduled: new Date(NOW.getTime() + 7 * DAY),
  });
  expect(await scheduleDeletion(h.db, randomUUID(), NOW)).toEqual({ refused: 'missing' });
});

it('a guest is refused (it could never sign in to cancel); so is a player in a match that is not over', async () => {
  const guest = await user(true);
  expect(await scheduleDeletion(h.db, guest, NOW)).toEqual({ refused: 'guest' });
  expect(await h.db.select().from(sessions).where(eq(sessions.userId, guest))).toHaveLength(1);
  const me = await user();
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status: 'playing',
    ownerMachine: 'm',
    leaseUntil: NOW,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: 2,
    settings: {},
    startedAt: NOW,
  });
  await h.db.insert(matchSeats).values({ matchId: id, seat: 0, userId: me });
  expect(await scheduleDeletion(h.db, me, NOW)).toEqual({ refused: 'inMatch' });
});
