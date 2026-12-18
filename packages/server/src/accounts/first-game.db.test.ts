/** #95 on Postgres: «Перша гра» once per account (D176), still offered after a match with friends (D156). */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchSeats, matches, users } from '../db/schema.ts';
import { PgFirstGameStore } from './first-game.ts';

let h: DbHandle;
let store: PgFirstGameStore;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  store = new PgFirstGameStore(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p' });
  return id;
}

/** A finished match with these people and bots for the other seats. */
async function finished(people: readonly string[], seats = 4): Promise<void> {
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: 'm',
    leaseUntil: new Date(),
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats,
    settings: {},
  });
  await h.db.insert(matchSeats).values(
    Array.from({ length: seats }, (_, seat) => ({
      matchId: id,
      seat,
      userId: people[seat] ?? null,
      botLevel: people[seat] === undefined ? 'easy' : null,
    })),
  );
}

describe('PgFirstGameStore', () => {
  it('a new account may once; parallel claims let one through', async () => {
    const a = await user();
    const both = await Promise.all([store.claim(a, new Date()), store.claim(a, new Date())]);
    expect(both.filter(Boolean)).toHaveLength(1);
    expect(await store.claim(a, new Date())).toBe(false);
    const [row] = await h.db.select({ at: users.firstGameAt }).from(users).where(eq(users.id, a));
    expect(row?.at).toBeInstanceOf(Date);
  });

  it('a finished solo match with bots uses it up; matches with friends do not (D156)', async () => {
    const solo = await user();
    await finished([solo]);
    expect(await store.claim(solo, new Date())).toBe(false);
    const friend = await user();
    const other = await user();
    await finished([friend, other]);
    expect(await store.claim(friend, new Date())).toBe(true);
    const mixed = await user();
    const pal = await user();
    await finished([mixed, pal]);
    await finished([mixed]);
    expect(await store.claim(mixed, new Date())).toBe(false);
  });

  it('an unknown user is refused', async () => {
    expect(await store.claim(randomUUID(), new Date())).toBe(false);
  });
});
