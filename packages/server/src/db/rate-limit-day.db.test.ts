/**
 * З822: a rate-limit row goes a day after its window started, and no limit resets early because of it
 * (`pnpm --filter @rollisle/server test:db`, DATABASE_URL required).
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CODE_CHANGES } from '../friends/http.ts';
import { LIMITS } from '../rate-limit.ts';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { migrateDb } from './migrate.ts';
import { rateLimits } from './schema.ts';
import {
  PgRateLimitStore,
  RATE_LIMIT_KEEP_MS,
  RATE_LIMIT_PRUNE_EVERY_MS,
} from './rate-limit-store.ts';

let h: DbHandle;
// Long ago, so that these prunes leave the rows of other test files alone.
const T0 = Date.parse('2020-01-01T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

describe('rate-limit rows live for a day (З822)', () => {
  it('are kept no longer than a day and never shorter than a window', () => {
    expect(RATE_LIMIT_KEEP_MS).toBe(DAY);
    expect(RATE_LIMIT_PRUNE_EVERY_MS).toBeLessThanOrEqual(60 * 60 * 1000);
    for (const { windowMs } of [...Object.values(LIMITS), CODE_CHANGES])
      expect(windowMs).toBeLessThanOrEqual(RATE_LIMIT_KEEP_MS);
  });

  it('a used-up daily limit stays used up through a prune until its day ends', async () => {
    const { windowMs, max } = LIMITS.guestDay;
    const key = `guest-day:${randomUUID()}`;
    const store = new PgRateLimitStore(h.db);
    for (let i = 0; i < max; i++) await store.hit(key, windowMs, max, T0);
    await store.prune(T0 + DAY - 1);
    expect((await store.hit(key, windowMs, max, T0 + DAY - 1)).allowed).toBe(false);
    await store.prune(T0 + DAY);
    expect((await store.hit(key, windowMs, max, T0 + DAY)).allowed).toBe(true);
  });

  it('the row is gone once its day has passed, whatever its window', async () => {
    const key = `code:${randomUUID()}`;
    const store = new PgRateLimitStore(h.db);
    await store.hit(key, LIMITS.codeJoin.windowMs, 1, T0);
    const left = async () =>
      (await h.db.select().from(rateLimits).where(eq(rateLimits.key, key))).length;
    await store.prune(T0 + DAY);
    expect(await left()).toBe(1);
    await store.prune(T0 + DAY + 1);
    expect(await left()).toBe(0);
  });
});
