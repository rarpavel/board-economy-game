/** Safety audit r1 H3 (D314) on Postgres: reports about behaviour in a match and anything else are stored. */
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { reports, users } from '../db/schema.ts';
import { report } from './friends.ts';

const NOW = new Date('2027-04-02T10:00:00Z');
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
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: `p${id.slice(0, 4)}` });
  return id;
}

it('behaviour and other reasons are stored, each kind once a day', async () => {
  const [a, b] = [await user(), await user()];
  const match = randomUUID();
  expect(await report(h.db, a, b, 'behavior', match, NOW)).toBe(true);
  expect(await report(h.db, a, b, 'other', null, NOW)).toBe(true);
  expect(await report(h.db, a, b, 'behavior', match, NOW)).toBe(true);
  const rows = await h.db
    .select({ kind: reports.kind, matchId: reports.matchId })
    .from(reports)
    .where(and(eq(reports.reporter, a), eq(reports.targetUser, b)));
  expect(rows.map((r) => r.kind).sort()).toEqual(['behavior', 'other']);
  expect(rows.find((r) => r.kind === 'behavior')?.matchId).toBe(match);
});

it('an unknown kind is refused by the table', async () => {
  const [a, b] = [await user(), await user()];
  await expect(
    h.db.insert(reports).values({ reporter: a, targetUser: b, targetNick: 'x', kind: 'spam' }),
  ).rejects.toThrow();
});
