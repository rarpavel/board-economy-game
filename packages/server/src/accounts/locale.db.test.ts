/** #118 decision 5: the guest merge keeps the account's language and takes the guest's when the account has none. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { mergeGuestInto } from './merge.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(locale: string | null, anonymous = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: 'p',
    isAnonymous: anonymous,
    locale,
  });
  return id;
}

const localeOf = async (id: string) =>
  (await h.db.select({ l: users.locale }).from(users).where(eq(users.id, id)))[0]?.l;

describe('users.locale (#118)', () => {
  it('merge: the account keeps its language; an unset one takes the guest’s', async () => {
    const a = await user('uk');
    expect(await mergeGuestInto(h.db, await user('en', true), a)).toBe('merged');
    expect(await localeOf(a)).toBe('uk');
    const b = await user(null);
    expect(await mergeGuestInto(h.db, await user('en', true), b)).toBe('merged');
    expect(await localeOf(b)).toBe('en');
    const c = await user(null);
    expect(await mergeGuestInto(h.db, await user(null, true), c)).toBe('merged');
    expect(await localeOf(c)).toBeNull();
  });

  it('only uk, en or null', async () => {
    await expect(user('de')).rejects.toThrow();
  });
});
