/**
 * Spec §25 З930 (D1191) on Postgres: who may watch a table, and whose names they see. Every «no» is the same null.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { friendships, users } from './db/schema.ts';
import { block, unblock } from './friends/friends.ts';
import { friendsWatch, watchAccess, watchGateFromEnv, type WatchedSeat } from './watch.ts';

const NOW = new Date('2027-05-05T10:00:00Z');
const LATER = new Date(NOW.getTime() + 86_400_000);
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(nick: string, row: Partial<typeof users.$inferInsert> = {}): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({ id, name: nick, email: `${id}@example.invalid`, nick, ...row });
  return id;
}
async function befriend(a: string, b: string): Promise<void> {
  const [userLo, userHi] = a < b ? [a, b] : [b, a];
  await h.db.insert(friendships).values({ userLo, userHi });
}
const at = (...ids: string[]): WatchedSeat[] => ids.map((userId) => ({ userId, here: true }));
const names = async (viewer: string, seats: readonly WatchedSeat[]) => {
  const got = await watchAccess(h.db, viewer, seats, NOW);
  return got === null ? null : Object.fromEntries(got);
};

it('a friend of someone at the table watches and reads only the names of their own friends', async () => {
  const [me, friend, stranger] = [await user('Я'), await user('Оля'), await user('Чужий')];
  expect(await names(me, at(friend, stranger))).toBeNull();
  await befriend(me, friend);
  expect(await names(me, at(friend, stranger))).toEqual({ [friend]: 'Оля' });
  expect(await names(me, at(stranger))).toBeNull();
  expect(await names(me, [])).toBeNull();
  // A friend of the friend is still a stranger to the watcher.
  await befriend(friend, stranger);
  expect(await names(stranger, at(friend))).toEqual({ [friend]: 'Оля' });
  expect(await names(me, at(stranger))).toBeNull();
});

it('a player of the match does not watch it', async () => {
  const [me, friend] = [await user('Я'), await user('Оля')];
  await befriend(me, friend);
  expect(await names(me, at(friend, me))).toBeNull();
});

it('a 13–17 player at the table closes it for everyone, their own friends too', async () => {
  const [me, friend] = [await user('Я'), await user('Оля')];
  const teen = await user('Підліток', { minorUntil: LATER });
  await befriend(me, friend);
  await befriend(me, teen);
  expect(await names(me, at(friend, teen))).toBeNull();
  expect(await names(me, at(teen))).toBeNull();
  // 18 already: an ordinary player.
  const grown = await user('Дорослий', { minorUntil: NOW });
  expect(await names(me, at(friend, grown))).toEqual({ [friend]: 'Оля' });
});

it('a 13–17 player may watch a friend’s table of adults', async () => {
  const [teen, friend] = [await user('Підліток', { minorUntil: LATER }), await user('Оля')];
  await befriend(teen, friend);
  expect(await names(teen, at(friend))).toEqual({ [friend]: 'Оля' });
});

it('a block either way with anyone at the table closes it for the watcher only', async () => {
  const [me, friend, other] = [await user('Я'), await user('Оля'), await user('Інший')];
  const second = await user('Друга подруга');
  await befriend(me, friend);
  await befriend(second, friend);
  for (const [a, b] of [
    [me, other],
    [other, me],
  ] as const) {
    await block(h.db, a, b, NOW);
    expect(await names(me, at(friend, other))).toBeNull();
    expect(await names(second, at(friend, other))).toEqual({ [friend]: 'Оля' });
    await unblock(h.db, a, b);
  }
  expect(await names(me, at(friend, other))).toEqual({ [friend]: 'Оля' });
});

it('a friend who hides the status lets nobody in and is not named', async () => {
  const [me, hidden, friend] = [
    await user('Я'),
    await user('Тиха', { showOnline: false }),
    await user('Оля'),
  ];
  await befriend(me, hidden);
  expect(await names(me, at(hidden))).toBeNull();
  await befriend(me, friend);
  expect(await names(me, at(hidden, friend))).toEqual({ [friend]: 'Оля' });
});

it('a friend who left the match no longer lets anyone in', async () => {
  const [me, friend, other] = [await user('Я'), await user('Оля'), await user('Інший')];
  await befriend(me, friend);
  expect(await names(me, [{ userId: friend, here: false }, ...at(other)])).toBeNull();
});

it('an account being deleted or gone, or a suspended watcher: no', async () => {
  const [me, friend] = [await user('Я'), await user('Оля')];
  await befriend(me, friend);
  expect(await names(me, at(friend, randomUUID()))).toBeNull();
  expect(await names(me, at(friend, await user('Йде', { deletionAt: LATER })))).toBeNull();
  await h.db.update(users).set({ suspendedUntil: LATER }).where(eq(users.id, me));
  expect(await names(me, at(friend))).toBeNull();
  await h.db.update(users).set({ suspendedUntil: null, deletionAt: LATER }).where(eq(users.id, me));
  expect(await names(me, at(friend))).toBeNull();
  expect(await names(randomUUID(), at(friend))).toBeNull();
});

it('the server switch: only `on` with a database turns the rules on', async () => {
  expect(watchGateFromEnv({ WATCH_FRIENDS: 'off' }, h.db)).toBe('closed');
  expect(watchGateFromEnv({ WATCH_FRIENDS: 'ON' }, h.db)).toBe('closed');
  const gate = watchGateFromEnv({ WATCH_FRIENDS: 'on' }, h.db);
  expect(typeof gate).toBe('object');
  const [me, friend] = [await user('Я'), await user('Оля')];
  await befriend(me, friend);
  expect((await friendsWatch(h.db).access(me, at(friend), NOW))?.get(friend)).toBe('Оля');
});
