/** З830 on Postgres: who gets on the list of deletions, and what the list does to a restored backup. */
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { userPid } from '../analytics/analytics.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { analyticsEvents, deletedUsers, sessions, users } from '../db/schema.ts';
import { DELETED_USER_KEEP_MS, RULES } from '../retention/rules.ts';
import { deleteUsersIn } from './delete.ts';
import { applyDeletions } from './deletion-list.ts';
import { mergeGuestInto } from './merge.ts';

const DAY = 86_400_000;
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(
  over: Partial<typeof users.$inferInsert> = {},
  id: string = randomUUID(),
): Promise<string> {
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p', ...over });
  await h.db
    .insert(sessions)
    .values({ id, token: id, userId: id, expiresAt: new Date(Date.now() + DAY) });
  return id;
}
const remove = (id: string): Promise<number> => h.db.transaction((tx) => deleteUsersIn(tx, [id]));
const listed = async (...ids: string[]): Promise<Map<string, Date>> => {
  const r = await h.db.execute<{ id: string; at: Date | string }>(
    sql`select id, at from deletion_list where id in ${ids}`,
  );
  return new Map(r.rows.map((x) => [x.id, new Date(x.at)]));
};
const userOf = async (id: string) =>
  (await h.db.select().from(users).where(eq(users.id, id))).at(0);

describe('deletion_list', () => {
  it('holds a deleted player and an account in its undo window, and nobody else', async () => {
    const gone = await user();
    await remove(gone);
    const end = new Date(Date.now() + 3 * DAY);
    const waiting = await user({ deletionAt: end });
    const stays = await user();
    const list = await listed(gone, waiting, stays);
    expect([...list.keys()].sort()).toEqual([gone, waiting].sort());
    expect(list.get(waiting)).toEqual(end);
    await h.db.update(users).set({ deletionAt: null }).where(eq(users.id, waiting));
    expect((await listed(waiting)).size).toBe(0);
  });

  it('holds a merged guest only once the account goes too', async () => {
    const guest = await user({ isAnonymous: true });
    const account = await user();
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect((await listed(guest, account)).size).toBe(0);
    const end = new Date(Date.now() + 3 * DAY);
    await h.db.update(users).set({ deletionAt: end }).where(eq(users.id, account));
    expect((await listed(guest, account)).get(guest)).toEqual(end);
    await remove(account);
    const list = await listed(guest, account);
    expect(list.size).toBe(2);
    expect(list.get(guest)?.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('leaves out guests that a retention rule deletes: it finds them again', async () => {
    const old = await user({ isAnonymous: true, createdAt: new Date(Date.now() - 8 * DAY) });
    await RULES.find((r) => r.name === 'guestsWithoutMatches')?.deleteBatch(h.db, new Date(), 1000);
    expect(await userOf(old)).toBeUndefined();
    expect((await listed(old)).size).toBe(0);
  });

  it('forgets an id once no backup can hold the player', async () => {
    const [old, recent] = [randomUUID(), randomUUID()];
    await h.db.insert(deletedUsers).values([
      { id: old, at: new Date(Date.now() - DELETED_USER_KEEP_MS - 1000) },
      { id: recent, at: new Date(Date.now() - DELETED_USER_KEEP_MS + DAY) },
    ]);
    await RULES.find((r) => r.name === 'oldDeletedUsers')?.deleteBatch(h.db, new Date(), 1000);
    expect([...(await listed(old, recent)).keys()]).toEqual([recent]);
  });
});

describe('applyDeletions', () => {
  it('deletes again, keeps the time for the next list, and leaves the others', async () => {
    const [back, stays, unknown] = [await user(), await user(), randomUUID()];
    const at = new Date('2026-12-20T10:00:00Z');
    const list = [back, unknown].map((id) => ({ id, at }));
    expect(await applyDeletions(h.db, list)).toEqual({ deleted: 1, scheduled: 0 });
    expect(await userOf(back)).toBeUndefined();
    expect(await userOf(stays)).toBeDefined();
    // A second restore, from a still older backup, needs both of them.
    expect(await listed(back, unknown)).toEqual(
      new Map([
        [back, at],
        [unknown, at],
      ]),
    );
    expect(await applyDeletions(h.db, list)).toEqual({ deleted: 0, scheduled: 0 });
  });

  it('puts an account back into its undo window without sessions', async () => {
    const id = await user();
    const at = new Date(Date.now() + 2 * DAY);
    expect(await applyDeletions(h.db, [{ id, at }])).toEqual({ deleted: 0, scheduled: 1 });
    expect((await userOf(id))?.deletionAt).toEqual(at);
    expect(await h.db.select().from(sessions).where(eq(sessions.userId, id))).toEqual([]);
  });

  it('takes the events of the player too', async () => {
    const key = 'k'.repeat(32);
    const before = process.env['ANALYTICS_PID_KEY'];
    process.env['ANALYTICS_PID_KEY'] = key;
    try {
      const id = await user();
      const pid = userPid(id, key);
      await h.db
        .insert(analyticsEvents)
        .values({ ts: new Date(), name: 'game_start', userPid: pid, props: {} });
      await applyDeletions(h.db, [{ id, at: new Date(Date.now() - 1000) }]);
      expect(
        await h.db.select().from(analyticsEvents).where(eq(analyticsEvents.userPid, pid)),
      ).toEqual([]);
    } finally {
      if (before === undefined) delete process.env['ANALYTICS_PID_KEY'];
      else process.env['ANALYTICS_PID_KEY'] = before;
    }
  });
});
