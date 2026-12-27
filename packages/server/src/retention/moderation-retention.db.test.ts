/**
 * Safety audit r2 M5 (D341) on Postgres: moderation decisions are kept as long as closed reports (12 months, from the
 * decision or the end of its lock), and deleting a person wipes the operator text and the reported nick about them.
 */
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { deleteUsersIn } from '../accounts/delete.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { moderationLog, reports, users } from '../db/schema.ts';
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

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'Лис' });
  return id;
}

it('old decisions go after 12 months; a long lock keeps its row until 12 months after it ends', async () => {
  const target = await user();
  const rows = await h.db
    .insert(moderationLog)
    .values([
      {
        actor: 'op',
        targetUser: target,
        action: 'reset-nick',
        reason: 'old',
        at: new Date('2027-05-01'),
      },
      {
        actor: 'op',
        targetUser: target,
        action: 'reset-nick',
        reason: 'new',
        at: new Date('2028-01-01'),
      },
      {
        actor: 'op',
        targetUser: target,
        action: 'suspend',
        reason: 'long',
        at: new Date('2027-05-01'),
        until: new Date('2028-01-01'),
      },
    ])
    .returning({ id: moderationLog.id, reason: moderationLog.reason });
  const rule = RULES.find((r) => r.name === 'oldModerationLog');
  expect(rule).toBeDefined();
  await rule?.deleteBatch(h.db, NOW, 1000);
  const left = await h.db
    .select({ reason: moderationLog.reason })
    .from(moderationLog)
    .where(
      inArray(
        moderationLog.id,
        rows.map((r) => r.id),
      ),
    );
  expect(left.map((r) => r.reason).sort()).toEqual(['long', 'new']);
});

it('deleting the person wipes the operator text; an open report keeps the nick for the decision (D430)', async () => {
  const target = await user();
  const reporter = await user();
  await h.db
    .insert(moderationLog)
    .values({ actor: 'op', targetUser: target, action: 'reset-nick', reason: 'нік Іван Петренко' });
  const [rep] = await h.db
    .insert(reports)
    .values({ reporter, targetUser: target, kind: 'nick', targetNick: 'Іван Петренко' })
    .returning({ id: reports.id });
  await h.db.transaction((tx) => deleteUsersIn(tx, [target]));
  const [r] = await h.db
    .select()
    .from(reports)
    .where(eq(reports.id, rep?.id ?? ''));
  expect(r).toMatchObject({ targetUser: null, targetNick: 'Іван Петренко', reporter });
  const log = await h.db
    .select()
    .from(moderationLog)
    .where(eq(moderationLog.reason, 'нік Іван Петренко'));
  expect(log).toEqual([]);
});
