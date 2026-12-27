/** Safety audit r1 H2 (D313) on Postgres: decisions change the account and are logged with who, why and which report. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { reports, users } from '../db/schema.ts';
import {
  closeReport,
  decisionsAbout,
  lockNick,
  nickReplacedAt,
  resetNick,
  suspend,
} from './moderation.ts';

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

async function user(nick = 'Поганий нік', isAnonymous = false): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: nick, email: `${id}@example.invalid`, nick, isAnonymous });
  return id;
}
const row = async (id: string) => (await h.db.select().from(users).where(eq(users.id, id)))[0];

it('reset with a lock: a generated nick, typed nicks locked, two log rows tied to the report', async () => {
  const target = await user();
  const reporter = await user('Лис');
  const [r] = await h.db
    .insert(reports)
    .values({
      reporter,
      targetUser: target,
      targetNick: 'Поганий нік',
      kind: 'nick',
      createdAt: NOW,
    })
    .returning({ id: reports.id });
  const nick = await resetNick(
    h.db,
    target,
    'uk',
    { actor: 'op', reason: 'образа', reportId: r?.id ?? null, now: NOW },
    30,
  );
  expect(nick).not.toBeNull();
  const u = await row(target);
  expect(u?.nick).toBe(nick);
  expect(u?.nickLockedUntil?.getTime()).toBe(NOW.getTime() + 30 * DAY);
  expect(
    await closeReport(h.db, r?.id ?? '', 'actioned', NOW, { actor: 'op', reason: 'нік замінено' }),
  ).toBe(true);
  const log = await decisionsAbout(h.db, target);
  expect(log.map((l) => l.action).sort()).toEqual(['close-report', 'lock-nick', 'reset-nick']);
  expect(log.every((l) => l.actor === 'op')).toBe(true);
  expect(log.find((l) => l.action === 'close-report')?.reason).toBe('actioned: нік замінено');
  expect(log.every((l) => l.reportId === r?.id)).toBe(true);
});

it('suspend and lift; lock and unlock; an unknown user changes nothing', async () => {
  const target = await user();
  const d = { actor: 'op', reason: 'запити', now: NOW };
  expect(await suspend(h.db, target, 7, d)).toBe(true);
  expect((await row(target))?.suspendedUntil?.getTime()).toBe(NOW.getTime() + 7 * DAY);
  expect(await suspend(h.db, target, 0, d)).toBe(true);
  expect((await row(target))?.suspendedUntil).toBeNull();
  expect(await lockNick(h.db, target, 3, d)).toBe(true);
  expect(await lockNick(h.db, target, 0, d)).toBe(true);
  expect((await row(target))?.nickLockedUntil).toBeNull();
  expect((await decisionsAbout(h.db, target)).map((l) => l.action).sort()).toEqual([
    'lock-nick',
    'suspend',
    'unlock-nick',
    'unsuspend',
  ]);
  expect(await suspend(h.db, randomUUID(), 7, d)).toBe(false);
  expect(await resetNick(h.db, randomUUID(), 'uk', d)).toBeNull();
});

it('a guest signing into an account: the suspension, the nick lock and the log follow the person', async () => {
  const guest = await user('Гість', true);
  const account = await user('Лис');
  const d = { actor: 'op', reason: 'спам', reportId: null, now: NOW };
  expect(await suspend(h.db, guest, 7, d)).toBe(true);
  expect(await lockNick(h.db, guest, 30, d)).toBe(true);
  expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
  const u = await row(account);
  expect(u?.suspendedUntil?.getTime()).toBe(NOW.getTime() + 7 * DAY);
  expect(u?.nickLockedUntil?.getTime()).toBe(NOW.getTime() + 30 * DAY);
  expect((await decisionsAbout(h.db, account)).map((l) => l.action).sort()).toEqual([
    'lock-nick',
    'suspend',
  ]);
});

it('D335: the reset is reported for 30 days, then no more', async () => {
  const target = await user();
  expect(await nickReplacedAt(h.db, target, NOW)).toBeNull();
  await resetNick(h.db, target, 'uk', { actor: 'op', reason: 'образа', now: NOW });
  expect((await nickReplacedAt(h.db, target, NOW))?.getTime()).toBe(NOW.getTime());
  expect(await nickReplacedAt(h.db, target, new Date(NOW.getTime() + 31 * DAY))).toBeNull();
});
