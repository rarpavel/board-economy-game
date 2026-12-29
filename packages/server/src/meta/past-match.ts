/**
 * Spec §25 З750: one finished match of the player, opened from «Останні партії». `GET /api/profile/matches/{matchId}`
 * → `{ match }`: every seat's place and name, the room's field, and «Як складалася партія» (story.ts) when the match
 * has it. Only for a player who sat in the match; no user ids, tags or seat references.
 */
import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchResults, matchSeats, matches, snapshots } from '../db/schema.ts';
import { blockedAmong } from '../friends/friends.ts';
import { ROOM_SKIN } from '../invites/invites.ts';
import { peopleOf } from '../room-people.ts';
import type { SeatFacts } from './facts.ts';
import { replayable, type Unavailable } from './match-replay.ts';
import { storyOf, type StorySeat } from './story.ts';

export interface PastSeat {
  readonly seat: number;
  readonly place: number;
  /** `you` = the player who asks; `bot` = a bot from the lobby. */
  readonly who: 'you' | 'player' | 'bot';
  /**
   * The name the match showed: a 13–17 player's alias in it (D191, D431, D438). Null for the player who asks, for bots,
   * and for someone who deleted the account, or whom a block (either way) parts from the player: the client says
   * «Гравець N», the same for all of them.
   */
  readonly nick: string | null;
}

export interface PastMatch {
  readonly skin: string;
  readonly seats: readonly PastSeat[];
  /**
   * З751: the waiting-room slot of each person's seat, as the room told it (`seatSlots`): their colour in the match.
   * Empty for matches counted before.
   */
  readonly slots: readonly { readonly seat: number; readonly slot: number }[];
  /** Null for matches counted before З640. */
  readonly story: { readonly seats: readonly StorySeat[] } | null;
  /** З790: whether the match can be watched again (match-replay.ts). */
  readonly replay: 'ready' | Unavailable;
}

/** Null for a match the player did not sit in, and until the meta job counted it. */
export async function pastMatchOf(
  db: Db,
  userId: string,
  matchId: string,
  now: Date = new Date(),
): Promise<PastMatch | null> {
  const [mine] = await db
    .select({
      seat: matchResults.seat,
      createdAt: matches.createdAt,
      aliasScope: matches.aliasScope,
      settings: matches.settings,
      status: matches.status,
      finishedAt: matches.finishedAt,
      engineVersion: matches.engineVersion,
      storedSeq: snapshots.seq,
    })
    .from(matchResults)
    .innerJoin(matches, eq(matches.id, matchResults.matchId))
    .leftJoin(snapshots, eq(snapshots.matchId, matchResults.matchId))
    .where(and(eq(matchResults.matchId, matchId), eq(matchResults.userId, userId)));
  if (mine === undefined) return null;
  const rows = await db
    .select({
      seat: matchResults.seat,
      place: matchResults.place,
      facts: matchResults.facts,
      userId: matchSeats.userId,
      botLevel: matchSeats.botLevel,
    })
    .from(matchResults)
    .innerJoin(
      matchSeats,
      and(eq(matchSeats.matchId, matchResults.matchId), eq(matchSeats.seat, matchResults.seat)),
    )
    .where(eq(matchResults.matchId, matchId))
    .orderBy(asc(matchResults.place), asc(matchResults.seat));
  const others = rows.flatMap((r) => (r.userId === null || r.userId === userId ? [] : [r.userId]));
  const hidden = new Set(await blockedAmong(db, userId, others));
  // As of the match, not today: who was 13–17 in it keeps the alias after turning 18, or the alias would be undone.
  const people = await peopleOf(
    db,
    others.filter((id) => !hidden.has(id)),
    mine.createdAt,
    mine.aliasScope ?? matchId,
  );
  const skin = (mine.settings as { skin?: unknown } | null)?.skin;
  return {
    skin: typeof skin === 'string' ? skin : ROOM_SKIN,
    seats: rows.map((r) => {
      const bot = r.botLevel !== null;
      return {
        seat: r.seat,
        place: r.place,
        who: r.seat === mine.seat ? 'you' : bot ? 'bot' : 'player',
        nick:
          r.seat === mine.seat || bot || r.userId === null
            ? null
            : (people.get(r.userId)?.nick ?? null),
      };
    }),
    slots: rows.flatMap((r) => {
      const slot = (r.facts as SeatFacts).slot ?? null;
      return slot === null ? [] : [{ seat: r.seat, slot }];
    }),
    story: await storyOf(db, userId, matchId),
    replay: replayable({ ...mine, stored: mine.storedSeq !== null }, now),
  };
}
