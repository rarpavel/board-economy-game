/** Clarity audit r4 M18 (spec §25 З444) on Postgres: `GET /api/goals` names the XP a completed goal adds. */
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { GOAL_XP } from './goals.ts';
import { goalsOf } from './goals-store.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`select 1`);
});
afterAll(async () => {
  await h.close();
});

describe('goal XP in the goals view', () => {
  it('is the same GOAL_XP the meta job adds', async () => {
    const id = randomUUID();
    await h.db.insert(users).values({
      id,
      name: 'p',
      email: `${id}@example.invalid`,
      nick: `p${id.slice(0, 4)}`,
      isAnonymous: false,
      timeZone: 'Europe/Kyiv',
    });
    const view = await goalsOf(h.db, id, new Date(), 'test-key');
    expect(view.goals.length).toBeGreaterThan(0);
    expect(view.goalXp).toBe(GOAL_XP);
  });
});
