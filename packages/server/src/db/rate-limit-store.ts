/**
 * Rate-limit counters in Postgres (#70, spec 70 decision 2): one atomic upsert per request, so every server process
 * on the database shares the count. Fixed windows; a row is pruned a day after its window started (З822).
 */
import { eq, lt, sql } from 'drizzle-orm';
import { windowResult, type RateLimitResult, type RateLimitStore } from '../rate-limit.ts';
import type { Db } from './client.ts';
import { rateLimits } from './schema.ts';

/**
 * Rows older than this are pruned (З822): the Privacy Policy promises about a day. It must not be shorter than the
 * longest window (a day: `guestDay`, `CODE_CHANGES`), or that limit would reset early.
 */
export const RATE_LIMIT_KEEP_MS = 24 * 60 * 60 * 1000;
/** How often the server prunes: a row outlives its day by this much at most. */
export const RATE_LIMIT_PRUNE_EVERY_MS = 10 * 60 * 1000;

export class PgRateLimitStore implements RateLimitStore {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async hit(key: string, windowMs: number, max: number, now: number): Promise<RateLimitResult> {
    const at = new Date(now);
    const expired = sql`${rateLimits.windowStart} <= ${new Date(now - windowMs)}`;
    const rows = await this.db
      .insert(rateLimits)
      .values({ key, count: 1, windowStart: at })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
          windowStart: sql`case when ${expired} then ${at} else ${rateLimits.windowStart} end`,
        },
      })
      .returning({ count: rateLimits.count, windowStart: rateLimits.windowStart });
    const row = rows[0];
    if (row === undefined) throw new Error('rate limit upsert returned nothing');
    return windowResult(row.count, row.windowStart.getTime(), windowMs, max, now);
  }

  async peek(key: string, windowMs: number, max: number, now: number): Promise<RateLimitResult> {
    const rows = await this.db
      .select({ count: rateLimits.count, windowStart: rateLimits.windowStart })
      .from(rateLimits)
      .where(eq(rateLimits.key, key));
    const row = rows[0];
    if (row === undefined || now - row.windowStart.getTime() >= windowMs) {
      return windowResult(0, now, windowMs, max, now);
    }
    return windowResult(row.count + 1, row.windowStart.getTime(), windowMs, max, now);
  }

  /** Deletes windows that started before `now - RATE_LIMIT_KEEP_MS`; returns how many went. */
  async prune(now: number): Promise<number> {
    const r = await this.db
      .delete(rateLimits)
      .where(lt(rateLimits.windowStart, new Date(now - RATE_LIMIT_KEEP_MS)))
      .returning({ key: rateLimits.key });
    return r.length;
  }
}
