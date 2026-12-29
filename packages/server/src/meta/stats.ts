/**
 * З650 (D910): the player's own numbers for «Профіль». `GET /api/profile/stats` → `ProfileStats`. Counted on request
 * from `match_results` (nothing new is stored) over the matches «Останні партії» lists, so the two always agree; the
 * link to the player goes with the account (accounts/delete.ts), and so do these numbers.
 */
import { desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchResults, matches } from '../db/schema.ts';
import { playedToEnd } from './history.ts';

export interface ProfileStats {
  /** Finished matches the player did not leave. */
  readonly matches: number;
  /** Of them, first places (what «Останні партії» calls a win). */
  readonly wins: number;
  /** The role of most of these matches; of equally frequent ones, the latest played. Null without a role. */
  readonly role: string | null;
  /** How many times other players paid this player rent. */
  readonly rents: number;
  /** З651: the largest single rent received. Absent without one, or when only matches before З640 had rent. */
  readonly topRent?: number;
}

export async function statsOf(db: Pick<Db, 'select'>, userId: string): Promise<ProfileStats> {
  const role = sql<string | null>`${matchResults.facts}->>'role'`;
  const rows = await db
    .select({
      role,
      matches: sql<number>`count(*)::int`,
      wins: sql<number>`(count(*) filter (where ${matchResults.place} = 1))::int`,
      rents: sql<number>`coalesce(sum((${matchResults.facts}->>'rentReceived')::int), 0)::int`,
      topRent: sql<number | null>`max((${matchResults.facts}#>>'{story,rentGot,amount}')::int)`,
    })
    .from(matchResults)
    .innerJoin(matches, eq(matches.id, matchResults.matchId))
    .where(playedToEnd(userId))
    .groupBy(role)
    .orderBy(desc(sql`count(*)`), desc(sql`max(${matches.finishedAt})`));
  const sum = (pick: (r: (typeof rows)[number]) => number): number =>
    rows.reduce((n, r) => n + pick(r), 0);
  const topRent = Math.max(0, ...rows.map((r) => r.topRent ?? 0));
  return {
    matches: sum((r) => r.matches),
    wins: sum((r) => r.wins),
    role: rows.find((r) => r.role !== null)?.role ?? null,
    rents: sum((r) => r.rents),
    ...(topRent > 0 ? { topRent } : {}),
  };
}
