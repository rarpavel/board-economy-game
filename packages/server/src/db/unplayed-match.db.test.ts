/**
 * Scenario audit r2 group 5 M3: a room everyone left at the role pick is not a played match: it ends abandoned and
 * its people stay newcomers (`finished_matches` unchanged). A match with turns still counts.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { migrateDb } from './migrate.ts';
import { PgMatchStore } from './pg-store.ts';
import { matches } from './schema.ts';
import { users } from './auth-schema.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: false,
  });
  return id;
}

async function playOut(
  turns: readonly number[],
  substituted: readonly number[] = [],
): Promise<{ status: string; finished: number[] }> {
  const store = new PgMatchStore(h.db, `m-unplayed-${process.pid}`, 'test');
  const id = randomUUID();
  const people = [await user(), await user()];
  await store.createWaiting({ id, code: null, seats: 3, settings: {} });
  await store.start(
    id,
    [
      { seat: 0, userId: people[0] ?? null, tokenHash: 'a', botLevel: null },
      { seat: 1, userId: people[1] ?? null, tokenHash: 'b', botLevel: null },
      { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    new Date(),
  );
  await store.finish(
    id,
    new Date(),
    turns.map((total, seat) => ({ seat, total, substituted: substituted[seat] ?? 0 })),
  );
  const [m] = await h.db.select({ status: matches.status }).from(matches).where(eq(matches.id, id));
  const finished: number[] = [];
  for (const u of people) {
    const [r] = await h.db.select({ n: users.finishedMatches }).from(users).where(eq(users.id, u));
    finished.push(r?.n ?? -1);
  }
  return { status: m?.status ?? '', finished };
}

describe('a match nobody played a turn of', () => {
  it('ends abandoned and keeps its people new', async () => {
    expect(await playOut([0, 0])).toEqual({ status: 'abandoned', finished: [0, 0] });
  });

  it('turns only a substitute played for the people do not count', async () => {
    expect(await playOut([3, 2], [3, 2])).toEqual({ status: 'abandoned', finished: [0, 0] });
  });

  it('a match with turns still counts for everyone in it', async () => {
    expect(await playOut([5, 0])).toEqual({ status: 'finished', finished: [1, 1] });
  });
});
