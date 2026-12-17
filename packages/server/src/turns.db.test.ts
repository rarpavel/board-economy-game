/** #67: the seats' turn counters reach `match_seats` when the match finishes (D176, D263). */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { matchSeats } from './db/schema.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

describe('turn counters at the end (#67)', () => {
  it('finish writes turns_total and turns_substituted per human seat', async () => {
    const store = new PgMatchStore(h.db, `m-turns-${process.pid}`, 'test');
    const id = randomUUID();
    await store.createWaiting({ id, code: null, seats: 3, settings: {} });
    await store.start(
      id,
      [
        { seat: 0, userId: null, tokenHash: 'a', botLevel: null },
        { seat: 1, userId: null, tokenHash: 'b', botLevel: null },
        { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      ],
      new Date(),
    );
    await store.finish(id, new Date(), [
      { seat: 0, total: 12, substituted: 3 },
      { seat: 1, total: 11, substituted: 0 },
    ]);
    const rows = await h.db
      .select({
        seat: matchSeats.seat,
        total: matchSeats.turnsTotal,
        sub: matchSeats.turnsSubstituted,
      })
      .from(matchSeats)
      .where(eq(matchSeats.matchId, id))
      .orderBy(matchSeats.seat);
    expect(rows).toEqual([
      { seat: 0, total: 12, sub: 3 },
      { seat: 1, total: 11, sub: 0 },
      { seat: 2, total: 0, sub: 0 },
    ]);
  });
});
