/**
 * Safety audit r3 M1 (spec §25 З170, D430) on Postgres: a reported player who deletes themselves leaves the nick in an
 * open report until it is decided, at most REPORT_GONE_TARGET_DAYS; a closed report loses it at once.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { deleteUsersIn } from '../accounts/delete.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { reports, users } from '../db/schema.ts';
import { closeReport } from '../friends/moderation.ts';
import { REPORT_GONE_TARGET_DAYS, RULES } from './rules.ts';

const DAY = 86_400_000;
const NOW = new Date('2028-06-15T00:00:00Z');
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

async function report(target: string, createdAt: Date): Promise<string> {
  const [r] = await h.db
    .insert(reports)
    .values({
      reporter: await user(),
      targetUser: target,
      kind: 'nick',
      targetNick: 'Поганий Нік',
      createdAt,
    })
    .returning({ id: reports.id });
  if (r === undefined) throw new Error('no report');
  return r.id;
}

async function nickOf(id: string): Promise<string | undefined> {
  const [r] = await h.db
    .select({ nick: reports.targetNick })
    .from(reports)
    .where(eq(reports.id, id));
  return r?.nick;
}

it('a closed report loses the nick when the player deletes themselves', async () => {
  const target = await user();
  const id = await report(target, NOW);
  expect(await closeReport(h.db, id, 'dismissed', NOW)).toBe(true);
  await h.db.transaction((tx) => deleteUsersIn(tx, [target]));
  expect(await nickOf(id)).toBe('');
});

it('closing an open report of a deleted player clears the nick it kept', async () => {
  const target = await user();
  const id = await report(target, NOW);
  await h.db.transaction((tx) => deleteUsersIn(tx, [target]));
  expect(await nickOf(id)).toBe('Поганий Нік');
  expect(await closeReport(h.db, id, 'actioned', NOW)).toBe(true);
  expect(await nickOf(id)).toBe('');
});

it(`the retention job clears the nick of an open report older than ${REPORT_GONE_TARGET_DAYS} days, not a newer one`, async () => {
  const target = await user();
  const old = await report(target, new Date(NOW.getTime() - (REPORT_GONE_TARGET_DAYS + 1) * DAY));
  const fresh = await report(target, new Date(NOW.getTime() - (REPORT_GONE_TARGET_DAYS - 1) * DAY));
  const alive = await report(await user(), new Date(NOW.getTime() - 60 * DAY));
  await h.db.transaction((tx) => deleteUsersIn(tx, [target]));
  const rule = RULES.find((r) => r.name === 'goneReportTargets');
  expect(rule).toBeDefined();
  expect(await rule?.count(h.db, NOW)).toBeGreaterThanOrEqual(1);
  await rule?.deleteBatch(h.db, NOW, 1000);
  expect(await nickOf(old)).toBe('');
  expect(await nickOf(fresh)).toBe('Поганий Нік');
  // A player who is still here keeps the nick in the report: only a deleted target's goes.
  expect(await nickOf(alive)).toBe('Поганий Нік');
  const [row] = await h.db
    .select({ status: reports.status })
    .from(reports)
    .where(eq(reports.id, old));
  expect(row?.status).toBe('open');
});
