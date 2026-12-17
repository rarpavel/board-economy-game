/**
 * #70 rate-limit counters against a real Postgres (`pnpm --filter @rollisle/server test:db`, DATABASE_URL required).
 * Each test uses fresh keys, so the suite needs no cleanup between tests.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LIMITS } from '../rate-limit.ts';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { migrateDb } from './migrate.ts';
import { PgRateLimitStore, RATE_LIMIT_KEEP_MS } from './rate-limit-store.ts';

let a: DbHandle;
let b: DbHandle;
const T0 = Date.parse('2026-12-17T12:00:00Z');
const { windowMs, max } = LIMITS.codeJoin;

beforeAll(async () => {
  a = connect(databaseUrl());
  b = connect(databaseUrl());
  await migrateDb(a.db);
});
afterAll(async () => {
  await a.close();
  await b.close();
});

describe('PgRateLimitStore (#70)', () => {
  it('two server processes on one database share the counter; the limit+1-th request is refused', async () => {
    const key = `code:${randomUUID()}`;
    const one = new PgRateLimitStore(a.db);
    const two = new PgRateLimitStore(b.db);
    for (let i = 0; i < max; i++) {
      const store = i % 2 === 0 ? one : two;
      expect((await store.hit(key, windowMs, max, T0 + i)).allowed).toBe(true);
    }
    const refused = await two.hit(key, windowMs, max, T0 + max);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterMs).toBe(windowMs - max);
    expect((await one.peek(key, windowMs, max, T0 + max)).allowed).toBe(false);
  });

  it('concurrent hits are counted atomically', async () => {
    const key = `code:${randomUUID()}`;
    const one = new PgRateLimitStore(a.db);
    const two = new PgRateLimitStore(b.db);
    const results = await Promise.all(
      Array.from({ length: max + 5 }, (_, i) =>
        (i % 2 === 0 ? one : two).hit(key, windowMs, max, T0),
      ),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(max);
  });

  it('a new window starts once the old one has ended', async () => {
    const key = `code:${randomUUID()}`;
    const store = new PgRateLimitStore(a.db);
    for (let i = 0; i <= max; i++) await store.hit(key, windowMs, max, T0);
    expect((await store.peek(key, windowMs, max, T0 + windowMs - 1)).allowed).toBe(false);
    expect((await store.peek(key, windowMs, max, T0 + windowMs)).allowed).toBe(true);
    expect((await store.hit(key, windowMs, max, T0 + windowMs)).allowed).toBe(true);
  });

  it('peek of an unknown key allows and writes nothing', async () => {
    const key = `code:${randomUUID()}`;
    const store = new PgRateLimitStore(a.db);
    expect(await store.peek(key, windowMs, 1, T0)).toEqual({ allowed: true, retryAfterMs: 0 });
    expect((await store.hit(key, windowMs, 1, T0)).allowed).toBe(true);
  });

  it('prune deletes only windows older than two days', async () => {
    const old = `code:${randomUUID()}`;
    const fresh = `code:${randomUUID()}`;
    const store = new PgRateLimitStore(a.db);
    await store.hit(old, windowMs, max, T0);
    await store.hit(fresh, windowMs, max, T0 + RATE_LIMIT_KEEP_MS);
    expect(await store.prune(T0 + RATE_LIMIT_KEEP_MS + 1)).toBeGreaterThanOrEqual(1);
    // The pruned key starts from 1 again; the fresh one keeps its count.
    expect((await store.hit(old, windowMs, 1, T0 + RATE_LIMIT_KEEP_MS + 2)).allowed).toBe(true);
    expect((await store.hit(fresh, windowMs, 1, T0 + RATE_LIMIT_KEEP_MS + 2)).allowed).toBe(false);
  });
});
