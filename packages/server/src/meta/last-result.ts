/**
 * Retention audit H3: the player's latest finished match, so the hub can say how a match ended that the player did not
 * see to the end (a closed tab, the 30-minute pause). `GET /api/profile/last-result` → `{ result }`; the client shows
 * it once (up to 30 days, r2 M4), only for a match it joined on this device and whose results it did not show (net/lastResult.ts).
 */
import { and, desc, eq, gt, isNotNull } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchResults, matches } from '../db/schema.ts';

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
