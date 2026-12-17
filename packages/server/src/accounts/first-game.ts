/**
 * «Перша гра» once per account (#95 decision 1, D156, D176). Allowed while the account has not started one and has
 * no finished match where it was the only person (a match with friends does not count: D156 offers the first game
 * after a first room match too). Used up when the match starts, so a crash or a leave still counts.
 */
import { and, eq, isNotNull, isNull, notExists, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchSeats, matches, users } from '../db/schema.ts';

export interface FirstGameStore {
  /**
   * Uses up the first game when the account may still have one (no `first_game_at`, no finished solo match): one
   * atomic UPDATE, so parallel creates cannot both pass. False = not allowed.
   */
  claim(userId: string, now: Date): Promise<boolean>;
}

export class PgFirstGameStore implements FirstGameStore {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async claim(userId: string, now: Date): Promise<boolean> {
    const people = this.db
      .select({ n: sql<number>`count(*)` })
      .from(matchSeats)
      .where(and(eq(matchSeats.matchId, matches.id), isNotNull(matchSeats.userId)));
    const solo = this.db
      .select({ id: matches.id })
      .from(matchSeats)
      .innerJoin(matches, eq(matches.id, matchSeats.matchId))
      .where(
        and(eq(matchSeats.userId, userId), eq(matches.status, 'finished'), sql`(${people}) = 1`),
      );
    const rows = await this.db
      .update(users)
      .set({ firstGameAt: now })
      .where(and(eq(users.id, userId), isNull(users.firstGameAt), notExists(solo)))
      .returning({ id: users.id });
    return rows.length > 0;
  }
}
