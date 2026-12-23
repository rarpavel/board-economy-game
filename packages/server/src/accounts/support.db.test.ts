/** Safety audit r1 H5 (D321) on Postgres: support finds a player, exports their own data only, deletes on request. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import {
  accounts,
  blocks,
  friendships,
  matchSeats,
  matches,
  reports,
  sessions,
  userProgress,
  users,
} from '../db/schema.ts';
import { deleteUserNow, exportUser, findUsers } from './support.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(nick: string, over: Partial<typeof users.$inferInsert> = {}): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: nick, email: `${id}@example.invalid`, nick, ...over });
  return id;
}

it('find: by email, by nick#tag, by friend code, by id; a nick ignores case and LIKE signs', async () => {
  const mark = randomUUID().slice(0, 6);
  const a = await user(`Hill_${mark}`, {
    email: `Help-${mark}@Example.com`,
    tag: 42,
    friendCode: `Q${mark}`.toUpperCase(),
  });
  await user(`HillX${mark}`, { tag: 42 });
  expect((await findUsers(h.db, `help-${mark}@example.com`)).map((u) => u.id)).toEqual([a]);
  expect((await findUsers(h.db, `hill_${mark}#0042`)).map((u) => u.id)).toEqual([a]);
  expect((await findUsers(h.db, `hill_${mark}#42`)).map((u) => u.id)).toEqual([a]);
  expect((await findUsers(h.db, a)).map((u) => u.id)).toEqual([a]);
  expect((await findUsers(h.db, `q${mark}`)).map((u) => u.id)).toEqual([a]);
});

it('export: own rows; no secrets, no reports about the player, friends only as a count', async () => {
  const mail = `me-export-${randomUUID().slice(0, 8)}@example.com`;
  const me = await user('Me', { isAnonymous: false, email: mail });
  const other = await user('SecretFriendNick');
  const blocker = await user('Blocker');
  await h.db.insert(blocks).values({ blocker, blocked: me });
  await h.db.insert(userProgress).values({ userId: me, xpTotal: 120, level: 2 });
  await h.db.insert(accounts).values({
    id: randomUUID(),
    accountId: me,
    providerId: 'credential',
    userId: me,
    password: 'hash-must-not-leak',
  });
  await h.db.insert(sessions).values({
    id: randomUUID(),
    token: `token-must-not-leak-${mail}`,
    userId: me,
    expiresAt: new Date(Date.now() + 3_600_000),
    ipAddress: '203.0.113.7',
  });
  const [lo, hi] = me < other ? [me, other] : [other, me];
  await h.db.insert(friendships).values({ userLo: lo, userHi: hi });
  await h.db
    .insert(reports)
    .values({ reporter: other, targetUser: me, targetNick: 'Me', kind: 'nick' });
  await h.db
    .insert(reports)
    .values({ reporter: me, targetUser: other, targetNick: 'SecretFriendNick', kind: 'nick' });

  const data = await exportUser(h.db, me);
  expect(data).not.toBeNull();
  const json = JSON.stringify(data);
  expect(json).toContain(mail);
  expect(json).toContain('203.0.113.7');
  expect(json).toContain('"xpTotal":120');
  expect(json).toContain('"provider":"credential"');
  expect(json).not.toContain('hash-must-not-leak');
  expect(json).not.toContain('token-must-not-leak');
  expect(json).not.toContain('SecretFriendNick');
  expect(json).not.toContain(other);
  expect(json).not.toContain(blocker);
  expect(data?.['blocked']).toBe(0);
  expect(data?.['friends']).toBe(1);
  expect(data?.['reportsSent']).toHaveLength(1);
  expect(await exportUser(h.db, randomUUID())).toBeNull();
});

it('export: a guest placeholder address is not given out', async () => {
  const g = await user('Guest', { isAnonymous: true });
  const data = await exportUser(h.db, g);
  expect(JSON.stringify(data)).not.toContain('example.invalid');
});

it('delete: the player and their rows go at once, through the delete registry', async () => {
  const me = await user('Gone');
  await h.db.insert(userProgress).values({ userId: me, xpTotal: 5, level: 1 });
  expect(await deleteUserNow(h.db, me)).toBe('deleted');
  expect(await h.db.select().from(users).where(eq(users.id, me))).toEqual([]);
  expect(await h.db.select().from(userProgress).where(eq(userProgress.userId, me))).toEqual([]);
  expect(await deleteUserNow(h.db, me)).toBe('missing');
});

it('delete: refused while the player holds a seat in a match that is not over', async () => {
  const me = await user('Playing');
  const id = randomUUID();
  const now = new Date();
  await h.db.insert(matches).values({
    id,
    status: 'playing',
    ownerMachine: 'm',
    leaseUntil: now,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: 2,
    settings: {},
    startedAt: now,
  });
  await h.db.insert(matchSeats).values({ matchId: id, seat: 0, userId: me });
  expect(await deleteUserNow(h.db, me)).toBe('inMatch');
  expect(await h.db.select().from(users).where(eq(users.id, me))).toHaveLength(1);
  await h.db.update(matches).set({ status: 'finished', finishedAt: now }).where(eq(matches.id, id));
  expect(await deleteUserNow(h.db, me)).toBe('deleted');
});
