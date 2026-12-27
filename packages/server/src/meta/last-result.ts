/**
 * Retention audit H3: the player's latest finished match, so the hub can say how a match ended that the player did not
 * see to the end (a closed tab, the 30-minute pause). `GET /api/profile/last-result` → `{ result }`; the client shows
 * it once (up to 30 days, r2 M4), only for a match it joined on this device and whose results it did not show (net/lastResult.ts).
 */
import { ENGINE_VERSION } from '@rollisle/engine';
import { and, desc, eq, gt, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchResults, matchSeats, matches, snapshots } from '../db/schema.ts';

/** A result older than this is no news on the hub (retention audit r2 M4, З261: a week away still hears of it). */
export const LAST_RESULT_MAX_AGE_MS = 30 * 86_400_000;

export interface LastResult {
  readonly matchId: string;
  readonly place: number;
  /** XP of the match with completed weekly goals (`gained` of the meta job), else the match XP. */
  readonly xp: number;
  /** The level reached by this match, when it raised one. */
  readonly levelTo: number | null;
  /** XP came, but the clock stopped under the D243 threshold: no win, goals or achievements (r2 M4, З261). */
  readonly short: boolean;
  /** No XP because a bot played over half of this player's turns (xp.ts `substituted`, `ownTurns`; r3 M1, З269). */
  readonly byBot: boolean;
  /** XP came at ×0.6: the 4th or later bots-only match of the day (xp.ts `botsCut`; retention r3 L7, З443). */
  readonly botsCut: boolean;
  readonly finishedAt: string;
}

export async function lastResultOf(
  db: Pick<Db, 'select'>,
  userId: string,
  now: Date,
): Promise<LastResult | null> {
  const [row] = await db
    .select({
      matchId: matchResults.matchId,
      place: matchResults.place,
      xp: matchResults.xp,
      breakdown: matchResults.xpBreakdown,
      countedProgress: matchResults.countedProgress,
      finishedAt: matches.finishedAt,
    })
    .from(matchResults)
    .innerJoin(matches, eq(matches.id, matchResults.matchId))
    .where(
      and(
        eq(matchResults.userId, userId),
        isNotNull(matches.finishedAt),
        gt(matches.finishedAt, new Date(now.getTime() - LAST_RESULT_MAX_AGE_MS)),
      ),
    )
    .orderBy(desc(matches.finishedAt))
    .limit(1);
  if (row === undefined || row.finishedAt === null) return null;
  const b = (row.breakdown ?? {}) as Record<string, unknown>;
  const gained = Number.isInteger(b['gained']) ? (b['gained'] as number) : row.xp;
  const levelTo = Number.isInteger(b['levelTo']) ? (b['levelTo'] as number) : null;
  return {
    matchId: row.matchId,
    place: row.place,
    xp: gained,
    levelTo,
    short: row.xp > 0 && !row.countedProgress,
    byBot: row.xp === 0 && (b['zero'] === 'substituted' || b['zero'] === 'ownTurns'),
    botsCut: row.xp > 0 && b['botsCut'] === true,
    finishedAt: row.finishedAt.toISOString(),
  };
}

/** Backlog C09, C18 (spec §25 З456, З458): a match closed without a result is news on the hub this long. */
export const CANCELLED_MAX_AGE_MS = 86_400_000;

/**
 * Why a match of the player was closed without a result: `update` = an update stopped it (a rollback to another rules
 * version leaves a match nobody can play on: abandoned at the restore, D164, З456); `idle` = the room ended it, but no
 * person made a turn in it, so it does not count (pg-store `finish`, scenario audit r2 g5 M3; backlog C18, З458).
 */
export type ClosedWhy = 'update' | 'idle';

/**
 * Backlog C09, C18 (spec §25 З456, З458): the player's latest match closed without a result, if it ended after `after`
 * and within a day. The room's last snapshot tells the two apart: a match the room ended is `finished` there, a
 * stopped one is still in play. A seat left with «Вийти» is no news. Known limits: a stopped match of these rules
 * (a restore that failed for another reason) is not told; a played match whose final write was lost and that a rollback
 * then abandoned reads as idle (rare).
 */
export async function cancelledByUpdateOf(
  db: Pick<Db, 'select'>,
  userId: string,
  now: Date,
  after: Date | null,
): Promise<{ readonly matchId: string; readonly why: ClosedWhy } | null> {
  const since = new Date(now.getTime() - CANCELLED_MAX_AGE_MS);
  const [row] = await db
    .select({
      matchId: matches.id,
      state: sql<string | null>`${snapshots.state}->>'status'`,
    })
    .from(matches)
    .innerJoin(matchSeats, eq(matchSeats.matchId, matches.id))
    .leftJoin(snapshots, eq(snapshots.matchId, matches.id))
    .where(
      and(
        eq(matchSeats.userId, userId),
        isNull(matchSeats.leftSeq),
        eq(matches.status, 'abandoned'),
        // Closed by the room (idle) or stopped with other rules (update); a same-rules match whose restore failed
        // otherwise is no news and does not hide an older one.
        or(
          sql`${snapshots.state}->>'status' = 'finished'`,
          ne(matches.engineVersion, ENGINE_VERSION),
        ),
        isNotNull(matches.finishedAt),
        gt(matches.finishedAt, after !== null && after > since ? after : since),
      ),
    )
    .orderBy(desc(matches.finishedAt))
    .limit(1);
  if (row === undefined) return null;
  return { matchId: row.matchId, why: row.state === 'finished' ? 'idle' : 'update' };
}
