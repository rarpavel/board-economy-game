/** Safety audit r3 L1 (D432) on Postgres: the copy of the data names no friend by id, also inside achievement sets. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { userAchievementSets, users } from '../db/schema.ts';
import { exportUser } from './support.ts';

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
  await h.db.insert(users).values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'Лис' });
  return id;
}

it('S08 keys are «friend N»; other sets keep their keys', async () => {
  const me = await user();
  const [f1, f2] = [randomUUID(), randomUUID()];
  await h.db.insert(userAchievementSets).values([
    { userId: me, achId: 'S08', key: f1, value: 3 },
    { userId: me, achId: 'S08', key: f2, value: 1 },
    { userId: me, achId: 'C05', key: 'skin.ua', value: 1 },
  ]);
  const copy = await exportUser(h.db, me);
  const text = JSON.stringify(copy);
  expect(text).not.toContain(f1);
  expect(text).not.toContain(f2);
  const sets = (copy?.['achievementSets'] ?? []) as { achId: string; key: string; value: number }[];
  expect(sets.filter((s) => s.achId === 'S08').map((s) => s.key)).toEqual(['friend 1', 'friend 2']);
  expect(
    sets
      .filter((s) => s.achId === 'S08')
      .map((s) => s.value)
      .sort(),
  ).toEqual([1, 3]);
  expect(sets.find((s) => s.achId === 'C05')?.key).toBe('skin.ua');
});
