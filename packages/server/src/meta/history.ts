/**
 * Retention audit r2 M5 (З265): the player's last finished matches for «Профіль» (date, place, XP, with bots or with
 * people). `GET /api/profile/matches` → `{ matches }`. Only the player's own seats; other players are a count, never a
 * nick or an id.
 */
import { and, desc, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchResults, matchSeats, matches } from '../db/schema.ts';

/** How many matches the profile lists. */
export const HISTORY_LIMIT = 5;

export interface HistoryEntry {
  readonly matchId: string;
  readonly place: number;
  /** XP of the match with completed weekly goals (`gained` of the meta job), else the match XP. */
  readonly xp: number;
  /** People in the match, this player included (1 = only bots besides). */
  readonly people: number;
  readonly finishedAt: string;
  /**
   * Retention audit r3 (З423): why a match gave 0 XP, when a bot played most of the player's turns
   * (`ownTurns`, `substituted`); absent otherwise. «Вийти» and an early surrender are not listed at all.
   */
  readonly zero?: 'byBot';
}

/** The player's finished matches (joined with `matches`), without those they left. Shared with stats.ts (З650). */
export const playedToEnd = (userId: string): SQL | undefined =>
  and(
    eq(matchResults.userId, userId),
    isNotNull(matches.finishedAt),
    // A match the player left with «Вийти» (or surrendered early) is not one they played to the end.
    sql`coalesce(${matchResults.xpBreakdown}->>'zero', '') not in ('leave', 'earlySurrender')`,
  );

export async function historyOf(db: Pick<Db, 'select'>, userId: string): Promise<HistoryEntry[]> {
  const people = db
    .select({ n: sql<number>`count(*)::int` })
    .from(matchSeats)
    .where(and(eq(matchSeats.matchId, matchResults.matchId), isNull(matchSeats.botLevel)));
  const rows = await db
    .select({
      matchId: matchResults.matchId,
      place: matchResults.place,
      xp: matchResults.xp,
      breakdown: matchResults.xpBreakdown,
      people: sql<number>`(${people})`,
      finishedAt: matches.finishedAt,
    })
    .from(matchResults)
    .innerJoin(matches, eq(matches.id, matchResults.matchId))
    .where(playedToEnd(userId))
    .orderBy(desc(matches.finishedAt))
    .limit(HISTORY_LIMIT);
  return rows.flatMap((r) => {
    if (r.finishedAt === null) return [];
    const b = (r.breakdown ?? {}) as Record<string, unknown>;
    const gained = Number.isInteger(b['gained']) ? (b['gained'] as number) : r.xp;
    const byBot = gained === 0 && (b['zero'] === 'ownTurns' || b['zero'] === 'substituted');
    return [
      {
        matchId: r.matchId,
        place: r.place,
        xp: gained,
        people: Math.max(1, Number(r.people)),
        finishedAt: r.finishedAt.toISOString(),
        ...(byBot ? { zero: 'byBot' as const } : {}),
      },
    ];
  });
}
