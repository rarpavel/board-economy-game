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

export interface SeatedUser {
  readonly userId: string;
  readonly seat: number;
}
/** The seats of a match running in this process, or null. They win over the seat rows, written a little later. */
export type LiveSeats = (matchId: string) => readonly SeatedUser[] | null;

/** The seated users of a match `me` sits or sat in; empty for any other match. */
async function seatedWith(
  db: Db,
  live: LiveSeats,
  me: string,
  matchId: string,
): Promise<readonly SeatedUser[]> {
  const rows = await db
    .select({ userId: matchSeats.userId, seat: matchSeats.seat })
    .from(matchSeats)
    .where(eq(matchSeats.matchId, matchId));
  const users = new Map(
    rows.flatMap((r) => (r.userId === null ? [] : [[r.seat, r.userId] as const])),
  );
  for (const s of live(matchId) ?? []) users.set(s.seat, s.userId);
  const seats = [...users].map(([seat, userId]) => ({ seat, userId }));
  return seats.some((s) => s.userId === me) ? seats : [];
}

/**
 * The user behind an id the client sent: a seat reference only for a match `me` sat in, else null; any other id (a
 * friend, a request, a blocked player, an older client) as it is.
 */
export async function userOfRef(
  db: Db,
  live: LiveSeats,
  me: string,
  id: string,
): Promise<string | null> {
  if (!id.startsWith('seat:')) return id;
  const m = SEAT_REF.exec(id);
  if (m === null) return null;
  const seats = await seatedWith(db, live, me, m[1] ?? '');
  return seats.find((s) => s.seat === Number(m[2]))?.userId ?? null;
}

/**
 * True unless `id` is a reference to a seat of another match: a request naming two matches would otherwise tell whether
 * the person of one also sat in the other.
 */
export const refFitsMatch = (id: string, matchId: string): boolean =>
  !id.startsWith('seat:') || id.startsWith(`seat:${matchId}:`);

/** The references of those of `known` (users the caller already has the ids of) who sit in the caller's match. */
export async function seatRefsOf(
  db: Db,
  live: LiveSeats,
  me: string,
  matchId: string,
  known: ReadonlySet<string>,
): Promise<{ userId: string; ref: string }[]> {
  if (!MATCH_ID.test(matchId)) return [];
  return (await seatedWith(db, live, me, matchId)).flatMap(({ userId, seat }) =>
    userId !== me && known.has(userId) ? [{ userId, ref: seatRef(matchId, seat) }] : [],
  );
}
