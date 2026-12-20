/** UI redesign S9 on Postgres: `GET /api/profile/progress` reads `user_progress`; no row means level 1. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { userProgress, users } from '../db/schema.ts';
import { progressView } from './rewards.ts';

let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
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

describe('progressView', () => {
  it('a user without progress is at level 1 with 150 XP to go', async () => {
    expect(await progressView(h.db, await user())).toEqual({
      level: 1,
      stars: 0,
      xpTotal: 0,
      xp: 0,
      next: 150,
    });
  });
  it('XP into the level from the stored total', async () => {
    const id = await user();
    await h.db.insert(userProgress).values({ userId: id, xpTotal: 580, level: 4 });
    expect(await progressView(h.db, id)).toEqual({
      level: 4,
      stars: 0,
      xpTotal: 580,
      xp: 10,
      next: 270,
    });
  });
});
