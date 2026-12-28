/** Spec §25 З509, З510 on Postgres: what the suspended player and the reporter are told, and what they are not. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { mergeGuestInto } from '../accounts/merge.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { reports, users } from '../db/schema.ts';
import { closeReport, moderationNotices, suspend } from './moderation.ts';

const NOW = new Date('2027-04-01T10:00:00Z');
const DAY = 86_400_000;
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
  await h.db.insert(users).values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p' });
  return id;
}
async function report(reporter: string, targetUser: string, kind: string): Promise<string> {
  const [r] = await h.db
    .insert(reports)
    .values({ reporter, targetUser, targetNick: 'p', kind, createdAt: NOW })
    .returning({ id: reports.id });
  return r?.id ?? '';
}

it('a suspension names the end and the kind of the report, never the operator text; lifted = nothing', async () => {
  const [target, reporter] = [await user(), await user()];
  const reportId = await report(reporter, target, 'invite');
  const decision = { actor: 'op', reason: 'скаржився Лис', reportId, now: NOW };
  await suspend(h.db, target, 7, decision);
  expect(await moderationNotices(h.db, target, NOW)).toEqual({
    suspension: { until: new Date(NOW.getTime() + 7 * DAY).toISOString(), reason: 'contact' },
  });
  expect(await moderationNotices(h.db, target, new Date(NOW.getTime() + 8 * DAY))).toEqual({});
  await suspend(h.db, target, 0, decision);
  expect(await moderationNotices(h.db, target, NOW)).toEqual({});
});

it('a suspension without a report, or set past the log, has the general reason', async () => {
  const target = await user();
  await h.db
    .update(users)
    .set({ suspendedUntil: new Date(NOW.getTime() + DAY) })
    .where(eq(users.id, target));
  expect((await moderationNotices(h.db, target, NOW)).suspension?.reason).toBe('other');
});

it('the reporter sees the last closed report for 30 days; the reported player does not', async () => {
  const [target, reporter] = [await user(), await user()];
  const [a, b] = [await report(reporter, target, 'nick'), await report(reporter, target, 'other')];
  expect(await moderationNotices(h.db, reporter, NOW)).toEqual({});
  await closeReport(h.db, a, 'actioned', NOW);
  const later = new Date(NOW.getTime() + DAY);
  await closeReport(h.db, b, 'dismissed', later);
  expect(await moderationNotices(h.db, reporter, later)).toEqual({
    reportOutcome: { at: later.toISOString(), status: 'dismissed' },
  });
  expect(await moderationNotices(h.db, reporter, new Date(later.getTime() + 31 * DAY))).toEqual({});
  expect(await moderationNotices(h.db, target, later)).toEqual({});
});

it('after a merge the reason belongs to the suspension that holds, not to the newest one', async () => {
  const [guest, account, reporter] = [await user(), await user(), await user()];
  await h.db.update(users).set({ isAnonymous: true }).where(eq(users.id, guest));
  await h.db.update(users).set({ isAnonymous: false }).where(eq(users.id, account));
  const nick = await report(reporter, guest, 'nick');
  const behavior = await report(reporter, account, 'behavior');
  await suspend(h.db, guest, 30, { actor: 'op', reason: 'x', reportId: nick, now: NOW });
  const next = new Date(NOW.getTime() + DAY);
  await suspend(h.db, account, 1, { actor: 'op', reason: 'x', reportId: behavior, now: next });
  expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
  expect((await moderationNotices(h.db, account, next)).suspension).toEqual({
    until: new Date(NOW.getTime() + 30 * DAY).toISOString(),
    reason: 'nick',
  });
});
