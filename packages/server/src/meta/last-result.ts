/**
 * Retention audit H3: the player's latest finished match, so the hub can say how a match ended that the player did not
 * see to the end (a closed tab, the 30-minute pause). `GET /api/profile/last-result` → `{ result }`; the client shows
 * it once (up to 30 days, r2 M4), only for a match it joined on this device and whose results it did not show (net/lastResult.ts).
 */
import { ENGINE_VERSION } from '@rollisle/engine';
import { and, desc, eq, gt, isNotNull, ne, notExists, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { journal, matchResults, matchSeats, matches } from '../db/schema.ts';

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

/** Backlog C09 (spec §25 З456): a match stopped by an update is news on the hub this long. */
export const CANCELLED_MAX_AGE_MS = 86_400_000;

/**
 * Backlog C09 (spec §25 З456): the player's latest match that an update stopped (a rollback to another rules version
 * leaves a match nobody can play on: it is abandoned, D164), if it ended after `after` and within a day. Other
 * abandoned matches (nobody played, D157: SYS_NO_HUMANS in the journal) are not told here. Known limit: a match whose
 * restore failed for another reason and whose rules version differs from this server's reads the same.
 */
export async function cancelledByUpdateOf(
  db: Pick<Db, 'select'>,
  userId: string,
  now: Date,
  after: Date | null,
): Promise<{ readonly matchId: string } | null> {
  const since = new Date(now.getTime() - CANCELLED_MAX_AGE_MS);
  const [row] = await db
    .select({ matchId: matches.id, finishedAt: matches.finishedAt })
    .from(matches)
    .innerJoin(matchSeats, eq(matchSeats.matchId, matches.id))
    .where(
      and(
        eq(matchSeats.userId, userId),
        eq(matches.status, 'abandoned'),
        ne(matches.engineVersion, ENGINE_VERSION),
        // A match that ended because nobody played (D157, SYS_NO_HUMANS) was not stopped by an update, even when the
        // rules version changed since (a forward deploy).
        notExists(
          db
            .select({ one: sql`1` })
            .from(journal)
            .where(
              and(
                eq(journal.matchId, matches.id),
                sql`${journal.action}->>'type' = 'SYS_NO_HUMANS'`,
              ),
            ),
        ),
        isNotNull(matches.finishedAt),
        gt(matches.finishedAt, after !== null && after > since ? after : since),
      ),
    )
    .orderBy(desc(matches.finishedAt))
    .limit(1);
  return row === undefined ? null : { matchId: row.matchId };
}
