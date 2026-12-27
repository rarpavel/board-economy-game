/**
 * #110 decision 7: inviting a friend to the inviter's waiting room. The invite is a row of the #99 table (`kind =
 * 'friend'`, `to_user`), 10 minutes; the friend sees it in the hub inbox and joins by the room code (the #110 block
 * check of code joins applies). A friend in a running match cannot be invited («друг у партії»).
 */
import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { blocks, invites, matchSeats, matches, users } from '../db/schema.ts';
import { createInvite } from '../invites/invites.ts';
import { areFriends, blockedEither } from './friends.ts';

export const FRIEND_INVITE_TTL_MS = 10 * 60 * 1000;

export type FriendInviteRefusal = 'notFriends' | 'inMatch';

/**
 * Decision 6 «у партії» as the inviter may see it: a seat in a `playing` match, and only when the friend shows
 * their status (`show_online`, never for 13–17). A hidden friend in a match gets the invite like anyone else, so
 * the refusal never tells what their status hides.
 */
async function visiblyInMatch(db: Db, userId: string, now: Date): Promise<boolean> {
  const [u] = await db
    .select({ showOnline: users.showOnline, minorUntil: users.minorUntil })
    .from(users)
    .where(eq(users.id, userId));
  if (u === undefined || !u.showOnline || (u.minorUntil !== null && u.minorUntil > now))
    return false;
  const [row] = await db
    .select({ id: matchSeats.matchId })
    .from(matchSeats)
    .innerJoin(matches, eq(matches.id, matchSeats.matchId))
    .where(and(eq(matchSeats.userId, userId), eq(matches.status, 'playing')))
    .limit(1);
  return row !== undefined;
}

/**
 * Invites friend `to` to room `roomId` (the caller checked that `from` sits in that waiting room). An open invite
 * of the same pair to the same room is returned again instead of a second one. A block reads as «not friends».
 */
export async function inviteFriend(
  db: Db,
  from: string,
  to: string,
  roomId: string,
  now: Date,
): Promise<
  { readonly id: string; readonly created: boolean } | { readonly refused: FriendInviteRefusal }
> {
  if (from === to || !(await areFriends(db, from, to)) || (await blockedEither(db, from, to)))
    return { refused: 'notFriends' };
  if (await visiblyInMatch(db, to, now)) return { refused: 'inMatch' };
  const [open] = await db
    .select({ id: invites.id })
    .from(invites)
    .where(
      and(
        eq(invites.kind, 'friend'),
        eq(invites.createdBy, from),
        eq(invites.toUser, to),
        eq(invites.roomId, roomId),
        gt(invites.expiresAt, now),
        isNull(invites.usedAt),
      ),
    );
  if (open !== undefined) return { id: open.id, created: false };
  const id = await createInvite(db, {
    kind: 'friend',
    roomId,
    createdBy: from,
    toUser: to,
    expiresAt: new Date(now.getTime() + FRIEND_INVITE_TTL_MS),
  });
  return { id, created: true };
}

export interface InboxInvite {
  readonly id: string;
  readonly fromUserId: string;
  readonly nick: string;
  readonly tag: number | null;
  /** The room code the friend joins with. */
  readonly code: string;
  readonly expiresAt: string;
}

/**
 * Open friend invites to `userId`, newest first, whose room still waits (`codeOf` gives its code, null once it
 * started or closed). Invites of a pair with a block either way are left out.
 */
export async function invitesTo(
  db: Db,
  userId: string,
  now: Date,
  codeOf: (roomId: string) => string | null,
): Promise<InboxInvite[]> {
  const rows = await db
    .select({
      id: invites.id,
      fromUserId: invites.createdBy,
      nick: users.nick,
      tag: users.tag,
      roomId: invites.roomId,
      expiresAt: invites.expiresAt,
    })
    .from(invites)
    .innerJoin(users, eq(users.id, invites.createdBy))
    .where(
      and(
        eq(invites.kind, 'friend'),
        eq(invites.toUser, userId),
        gt(invites.expiresAt, now),
        isNull(invites.usedAt),
        sql`not exists (select 1 from ${blocks} b where
          (b.blocker = ${invites.createdBy} and b.blocked = ${userId}) or
          (b.blocker = ${userId} and b.blocked = ${invites.createdBy}))`,
      ),
    )
    .orderBy(desc(invites.createdAt));
  return rows.flatMap((r) => {
    const code = codeOf(r.roomId);
    return code === null
      ? []
      : [
          {
            id: r.id,
            fromUserId: r.fromUserId,
            nick: r.nick,
            tag: r.tag,
            code,
            expiresAt: r.expiresAt.toISOString(),
          },
        ];
  });
}

/**
 * The friend answers an invite: `accept` uses it up and returns its room id, `dismiss` («Не зараз») only uses it
 * up. Null for an unknown, expired, used or someone else's invite.
 */
export async function answerInvite(
  db: Db,
  userId: string,
  id: string,
  now: Date,
): Promise<{ readonly roomId: string } | null> {
  const [row] = await db
    .update(invites)
    .set({ usedAt: now })
    .where(
      and(
        eq(invites.id, id),
        eq(invites.kind, 'friend'),
        eq(invites.toUser, userId),
        gt(invites.expiresAt, now),
        isNull(invites.usedAt),
      ),
    )
    .returning({ roomId: invites.roomId });
  return row ?? null;
}

/**
 * Network audit r3 M3: codes of the waiting rooms on another live machine (a rollout drains the old slot while the
 * new one answers the API) that live friend invites to `userId` lead to, by room id. Used ones count too: «Прийняти»
 * marks the invite used before it asks for the code.
 */
export async function peerWaitingCodes(
  db: Db,
  userId: string,
  self: string,
  now: Date,
): Promise<ReadonlyMap<string, string>> {
  const rows = await db
    .select({ roomId: invites.roomId, code: matches.code })
    .from(invites)
    // room_id is text (a Colyseus room id), matches.id the same id as uuid.
    .innerJoin(matches, sql`${matches.id}::text = ${invites.roomId}`)
    .where(
      and(
        eq(invites.kind, 'friend'),
        eq(invites.toUser, userId),
        gt(invites.expiresAt, now),
        eq(matches.status, 'waiting'),
        ne(matches.ownerMachine, self),
        gt(matches.leaseUntil, now),
      ),
    );
  return new Map(rows.flatMap((r) => (r.code === null ? [] : [[r.roomId, r.code] as const])));
}
