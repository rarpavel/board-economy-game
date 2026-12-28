/**
 * D771: what a player's client gets instead of another player's permanent id: the match and the seat. With the
 * permanent id two aliases of the same 13–17 player from two matches could be tied together. Everyone gets this form,
 * so it does not tell 13–17 apart either.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { matchSeats } from '../db/schema.ts';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const MATCH_ID = new RegExp(`^${UUID}$`);
const SEAT_REF = new RegExp(`^seat:(${UUID}):(\\d)$`);

export const seatRef = (matchId: string, seat: number): string => `seat:${matchId}:${seat}`;

/** The seated users of a match `me` sits or sat in; empty for any other match. */
async function seatedWith(
  db: Db,
  me: string,
  matchId: string,
): Promise<{ userId: string | null; seat: number }[]> {
  const rows = await db
    .select({ userId: matchSeats.userId, seat: matchSeats.seat })
    .from(matchSeats)
    .where(eq(matchSeats.matchId, matchId));
  return rows.some((r) => r.userId === me) ? rows : [];
}

/**
 * The user behind an id the client sent: a seat reference only for a match `me` sat in, else null; any other id (a
 * friend, a request, a blocked player, an older client) as it is.
 */
export async function userOfRef(db: Db, me: string, id: string): Promise<string | null> {
  if (!id.startsWith('seat:')) return id;
  const m = SEAT_REF.exec(id);
  if (m === null) return null;
  const seats = await seatedWith(db, me, m[1] ?? '');
  return seats.find((s) => s.seat === Number(m[2]))?.userId ?? null;
}

/** The references of those of `known` (users the caller already has the ids of) who sit in the caller's match. */
export async function seatRefsOf(
  db: Db,
  me: string,
  matchId: string,
  known: ReadonlySet<string>,
): Promise<{ userId: string; ref: string }[]> {
  if (!MATCH_ID.test(matchId)) return [];
  return (await seatedWith(db, me, matchId)).flatMap(({ userId, seat }) =>
    userId !== null && userId !== me && known.has(userId)
      ? [{ userId, ref: seatRef(matchId, seat) }]
      : [],
  );
}
