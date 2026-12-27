/** Safety audit r1 M2 (D323) on Postgres: the blocker sees whom they blocked, latest first; unblock removes the row. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { aliasLocale, minorAlias } from '../accounts/minor-alias.ts';
import { block, blockedOf, unblock } from './friends.ts';

const T0 = new Date('2027-04-04T10:00:00Z');
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(nick: string): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({ id, name: nick, email: `${id}@example.invalid`, nick, tag: 7 });
  return id;
}

it('lists the blocked players of the blocker only, latest first', async () => {
  const [me, fox, owl] = [await user('Я'), await user('Лис'), await user('Сич')];
  await block(h.db, me, fox, T0);
  await block(h.db, me, owl, new Date(T0.getTime() + 60_000));
  expect(await blockedOf(h.db, me)).toEqual([
    { userId: owl, nick: 'Сич', tag: 7 },
    { userId: fox, nick: 'Лис', tag: 7 },
  ]);
  // The blocked side learns nothing.
  expect(await blockedOf(h.db, fox)).toEqual([]);
  await unblock(h.db, me, owl);
  expect((await blockedOf(h.db, me)).map((b) => b.userId)).toEqual([fox]);
});

it('a blocked player of 13–17 is listed by an alias, not the nick (D431); an account being deleted is not listed', async () => {
  const me = await user('Я');
  const teen = await user('Підліток');
  await h.db
    .update(users)
    .set({ minorUntil: new Date(T0.getTime() + 365 * 86_400_000) })
    .where(eq(users.id, teen));
  const gone = await user('Піде');
  await h.db
    .update(users)
    .set({ deletionAt: new Date(T0.getTime() + 86_400_000) })
    .where(eq(users.id, gone));
  await block(h.db, me, teen, T0);
  await block(h.db, me, gone, T0);
  const alias = minorAlias(teen, `blocked:${me}`, aliasLocale('Підліток'));
  expect(alias.nick).not.toContain('Підліток');
  expect(await blockedOf(h.db, me, T0)).toEqual([{ userId: teen, ...alias }]);
});
