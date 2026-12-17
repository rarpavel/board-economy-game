/** #96 on Postgres: ledger load, batched upserts that never lower another match's progress, deleted users. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { userLedger, users } from '../db/schema.ts';
import { PgLedgerStore } from './store.ts';

let h: DbHandle;
let store: PgLedgerStore;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  store = new PgLedgerStore(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p' });
  return id;
}

describe('PgLedgerStore', () => {
  it('an unknown user or one without rows has an empty ledger', async () => {
    const a = await user();
    const got = await store.load([a, randomUUID()]);
    expect([...got.values()]).toEqual([{}, {}]);
  });

  it('saves and loads; shown never goes down, done stays true', async () => {
    const a = await user();
    await store.save([
      { userId: a, concept: 'L03', shown: 2, done: true },
      { userId: a, concept: 'L06', shown: 1, done: false },
    ]);
    // An older match writes less: kept as is.
    await store.save([
      { userId: a, concept: 'L03', shown: 1, done: false },
      { userId: a, concept: 'L06', shown: 3, done: true },
    ]);
    expect((await store.load([a])).get(a)).toEqual({
      L03: { shown: 2, done: true },
      L06: { shown: 3, done: true },
    });
  });

  it('a user deleted during the match: the others are still written', async () => {
    const a = await user();
    const gone = await user();
    await h.db.delete(users).where(eq(users.id, gone));
    await store.save([
      { userId: gone, concept: 'L01', shown: 0, done: true },
      { userId: a, concept: 'L01', shown: 0, done: true },
    ]);
    expect((await store.load([a])).get(a)).toEqual({ L01: { shown: 0, done: true } });
    expect(await h.db.select().from(userLedger).where(eq(userLedger.userId, gone))).toEqual([]);
  });

  it('rows go with the user (FK cascade)', async () => {
    const a = await user();
    await store.save([{ userId: a, concept: 'L01', shown: 1, done: false }]);
    await h.db.delete(users).where(eq(users.id, a));
    expect(await h.db.select().from(userLedger).where(eq(userLedger.userId, a))).toEqual([]);
  });
});
