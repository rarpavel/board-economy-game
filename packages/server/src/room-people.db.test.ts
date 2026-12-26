/** Scenario audit r1 group 3 L2 on Postgres: a restored match reads its seat users' nicks; 13–17 stay hidden, an account being deleted is left unnamed. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { users } from './db/schema.ts';
import { aliasLocale, minorAlias } from './accounts/minor-alias.ts';
import { peopleOf } from './room-people.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(
  nick: string,
  extra: { tag?: number; minorUntil?: Date; deletionAt?: Date } = {},
): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: nick, email: `${id}@example.invalid`, nick, ...extra });
  return id;
}

describe('names of a restored match (group 3 L2)', () => {
  it('nick and tag by user id; a 13–17 player has the alias of this match; an unknown id is absent', async () => {
    const now = new Date('2026-12-23T00:00:00Z');
    const lida = await user('Ліда', { tag: 42 });
    const teen = await user('Тінейджер', { minorUntil: new Date('2028-01-01') });
    const grown = await user('Дорослий', { minorUntil: new Date('2026-01-01') });
    const leaving = await user('Іде', { deletionAt: new Date('2027-01-20') });
    const ghost = randomUUID();
    const matchId = randomUUID();
    const got = await peopleOf(h.db, [lida, teen, grown, leaving, ghost], now, matchId);
    expect(got.get(lida)).toEqual({ nick: 'Ліда', tag: 42 });
    expect(got.get(teen)).toEqual({
      nick: minorAlias(teen, matchId, aliasLocale('Тінейджер')).nick,
      tag: null,
    });
    expect(got.get(grown)).toEqual({ nick: 'Дорослий', tag: null });
    expect(got.has(ghost)).toBe(false);
    expect(got.has(leaving)).toBe(false);
    expect((await peopleOf(h.db, [], now, matchId)).size).toBe(0);
  });
});
