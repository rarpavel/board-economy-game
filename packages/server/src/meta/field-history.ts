/**
 * Spec §25 З910: the fields a player finished and won counted matches on, read from the match results. The room writes
 * a chosen field to `matches.settings.skin` since fields can be chosen (18.12); without it the match had «Україна».
 */
import { ALL_FIELDS_PLAYED, ALL_FIELDS_WON, FIELD_ACHIEVEMENTS } from '@rollisle/skins';
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matches, matchResults } from '../db/schema.ts';
import { ROOM_SKIN } from '../invites/invites.ts';

export interface FieldPlayed {
  readonly skin: string;
  readonly won: boolean;
}

/** One row per field with a counted match (M7, D175); `without` leaves one match out. */
export async function fieldsPlayed(
  db: Pick<Db, 'select'>,
  userId: string,
  without?: string,
): Promise<FieldPlayed[]> {
  const skin = sql<string>`coalesce(${matches.settings}->>'skin', ${ROOM_SKIN}::text)`;
  return db
    .select({ skin: skin.as('field'), won: sql<boolean>`bool_or(${matchResults.countedWin})` })
    .from(matchResults)
    .innerJoin(matches, eq(matches.id, matchResults.matchId))
    .where(
      and(
        eq(matchResults.userId, userId),
        eq(matchResults.countedProgress, true),
        without === undefined ? undefined : sql`${matchResults.matchId} <> ${without}`,
      ),
    )
    .groupBy(sql`field`);
}

export interface FieldCount {
  readonly id: string;
  readonly count: number;
  readonly target: number;
  /** The fields still missing, for the «every field» achievements. */
  readonly left?: readonly string[];
}

/** The progress of every field achievement; a field outside the list (from the shop) counts for none. */
export function fieldCounts(played: readonly FieldPlayed[]): FieldCount[] {
  const every = (id: string, has: ReadonlySet<string>): FieldCount => {
    const left = FIELD_ACHIEVEMENTS.flatMap((f) => (has.has(f.skin) ? [] : [f.skin]));
    const target = FIELD_ACHIEVEMENTS.length;
    return { id, count: target - left.length, target, left };
  };
  const finished = new Set(played.map((p) => p.skin));
  const won = new Set(played.flatMap((p) => (p.won ? [p.skin] : [])));
  return [
    ...FIELD_ACHIEVEMENTS.map((f) => ({
      id: f.id,
      count: finished.has(f.skin) ? 1 : 0,
      target: 1,
    })),
    every(ALL_FIELDS_PLAYED, finished),
    every(ALL_FIELDS_WON, won),
  ];
}
