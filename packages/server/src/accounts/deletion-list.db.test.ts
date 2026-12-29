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
    const list = [back, unknown].map((id) => ({ id, at, what: 'deleted' as const }));
    expect(await applyDeletions(h.db, list)).toEqual({ deleted: 1, scheduled: 0, kept: 0 });
    expect(await userOf(back)).toBeUndefined();
    expect(await userOf(stays)).toBeDefined();
    // A second restore, from a still older backup, needs both of them.
    expect(await listed(back, unknown)).toEqual(
      new Map([
        [back, at],
        [unknown, at],
      ]),
    );
    expect(await applyDeletions(h.db, list)).toEqual({ deleted: 0, scheduled: 0, kept: 0 });
  });

  it('puts an account back into its undo window without sessions', async () => {
    const id = await user();
    const at = new Date(Date.now() + 2 * DAY);
    expect(await applyDeletions(h.db, [{ id, at, what: 'waiting' }])).toEqual({
      deleted: 0,
      scheduled: 1,
      kept: 0,
    });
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
      await applyDeletions(h.db, [{ id, at: new Date(Date.now() - 1000), what: 'deleted' }]);
      expect(
        await h.db.select().from(analyticsEvents).where(eq(analyticsEvents.userPid, pid)),
      ).toEqual([]);
    } finally {
      if (before === undefined) delete process.env['ANALYTICS_PID_KEY'];
      else process.env['ANALYTICS_PID_KEY'] = before;
    }
  });

  // One reading of the clock: DAYS(5) as the input and DAYS(5) as the expected value must be the same date.
  const NOW = Math.floor(Date.now() / 1000) * 1000;
  const DAYS = (n: number): Date => new Date(NOW + n * DAY);

  it('deletes an account whose undo window ended between the list and the restore', async () => {
    const id = await user();
    expect(await applyDeletions(h.db, [{ id, at: DAYS(-1), what: 'waiting' }])).toEqual({
      deleted: 1,
      scheduled: 0,
      kept: 0,
    });
    expect(await userOf(id)).toBeUndefined();
  });

  it('keeps a player who changed their mind after the backup', async () => {
    // Asked 8 days ago, so the backup's window is over; undone 5 days ago.
    const id = await user({ deletionAt: DAYS(-1) });
    expect(await applyDeletions(h.db, [{ id, at: DAYS(-5), what: 'undone' }])).toEqual({
      deleted: 0,
      scheduled: 0,
      kept: 1,
    });
    const u = await userOf(id);
    expect([u?.deletionAt, u?.deletionUndoneAt]).toEqual([null, DAYS(-5)]);
  });

  it('counts the later of a request and an undo, whichever side knows it', async () => {
    // The backup waits for the first request, the list for a second one after an undo.
    const again = await user({ deletionAt: DAYS(1) });
    await applyDeletions(h.db, [{ id: again, at: DAYS(5), what: 'waiting' }]);
    expect((await userOf(again))?.deletionAt).toEqual(DAYS(5));
    // A list older than the backup: the backup's own undo and its own newer request stand.
    const undone = await user({ deletionUndoneAt: DAYS(-1) });
    await applyDeletions(h.db, [{ id: undone, at: DAYS(5), what: 'waiting' }]);
    expect((await userOf(undone))?.deletionAt).toBeNull();
    const asked = await user({ deletionAt: DAYS(6) });
    await applyDeletions(h.db, [{ id: asked, at: DAYS(-3), what: 'undone' }]);
    expect((await userOf(asked))?.deletionAt).toEqual(DAYS(6));
  });
});

describe('marks the database leaves by itself (the previous release may still run)', () => {
  it('an undone deletion and an account deleted by plain SQL are on the list', async () => {
    const [undone, gone] = [
      await user({ deletionAt: new Date(Date.now() + DAY) }),
      await user({ deletionAt: new Date(Date.now() - DAY) }),
    ];
    await h.db.execute(sql`update users set deletion_at = null where id = ${undone}`);
    await h.db.execute(sql`delete from users where id = ${gone}`);
    const r = await h.db.execute<{ id: string; what: string }>(
      sql`select id, what from deletion_list where id in (${undone}, ${gone})`,
    );
    expect(new Map(r.rows.map((x) => [x.id, x.what]))).toEqual(
      new Map([
        [undone, 'undone'],
        [gone, 'deleted'],
      ]),
    );
  });
});
