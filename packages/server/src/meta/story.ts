/**
 * Spec §25 З640: «Як складалася партія» of the results: every seat's capital by rounds and its rent and group facts,
 * from `match_results.facts`. `GET /api/profile/matches/{matchId}/story` → `{ story }`. Only for a player who sat in
 * the match; seats are numbers, never a nick or an id (the match screen names them, D191).
 */
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchResults } from '../db/schema.ts';
import type { ExitKind, SeatFacts, SeatStory } from './facts.ts';

export interface StorySeat extends SeatStory {
  readonly seat: number;
  readonly place: number;
  readonly exit: ExitKind;
}

/** Null until the meta job counted the match, for facts written before З640, and for anyone else's match. */
export async function storyOf(
  db: Pick<Db, 'select'>,
  userId: string,
  matchId: string,
): Promise<{ readonly seats: readonly StorySeat[] } | null> {
  const rows = await db
    .select({
      seat: matchResults.seat,
      userId: matchResults.userId,
      place: matchResults.place,
      facts: matchResults.facts,
    })
    .from(matchResults)
    .where(eq(matchResults.matchId, matchId))
    .orderBy(asc(matchResults.seat));
  if (!rows.some((r) => r.userId === userId)) return null;
  const seats: StorySeat[] = [];
  for (const r of rows) {
    const f = r.facts as SeatFacts;
    if (f.story === undefined) return null;
    seats.push({ seat: r.seat, place: r.place, exit: f.exit, ...f.story });
  }
  return { seats };
}
