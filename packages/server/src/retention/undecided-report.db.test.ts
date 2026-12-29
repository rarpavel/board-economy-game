/**
 * Spec §25 З1043 (D1303) on Postgres: a report nobody decided goes 12 months after it was made; a decided one still
 * counts from the decision, however old the report itself is.
 */
import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { reports } from '../db/schema.ts';
import { RULES } from './rules.ts';

const NOW = new Date('2028-06-15T00:00:00Z');
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

it('an open report goes a year after it was made, a closed one a year after the decision', async () => {
  const row = (createdAt: string, closedAt: string | null) => ({
    id: randomUUID(),
    kind: 'nick',
    targetNick: 'Лис',
    createdAt: new Date(createdAt),
    status: closedAt === null ? 'open' : 'dismissed',
    closedAt: closedAt === null ? null : new Date(closedAt),
  });
  const oldOpen = row('2027-06-14T00:00:00Z', null);
  const newOpen = row('2027-06-16T00:00:00Z', null);
  const oldClosed = row('2027-01-01T00:00:00Z', '2027-06-14T00:00:00Z');
  const lateClosed = row('2027-01-01T00:00:00Z', '2027-06-16T00:00:00Z');
  const all = [oldOpen, newOpen, oldClosed, lateClosed];
  await h.db.insert(reports).values(all);
  const rule = RULES.find((r) => r.name === 'closedReports');
  if (rule === undefined) throw new Error('rule missing');
  expect(await rule.count(h.db, NOW)).toBeGreaterThanOrEqual(2);
  await rule.deleteBatch(h.db, NOW, 10_000);
  const left = await h.db
    .select({ id: reports.id })
    .from(reports)
    .where(
      inArray(
        reports.id,
        all.map((r) => r.id),
      ),
    );
  expect(left.map((r) => r.id).sort()).toEqual([newOpen.id, lateClosed.id].sort());
});
