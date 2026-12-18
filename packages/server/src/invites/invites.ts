/** #99 decision 1: invite records. The id is the secret in the link; nothing about the invitee is stored. */
import { randomInt } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { invites, type InviteKind } from '../db/schema.ts';

export const INVITE_ID_LENGTH = 10;
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** What an invite id looks like on the wire (routes and the client parse it with this). */
export const INVITE_ID = new RegExp(`^[0-9A-Za-z]{${INVITE_ID_LENGTH}}$`);

/** 10 characters of 62, about 59 bits, from crypto. */
export function newInviteId(): string {
  let id = '';
  for (let i = 0; i < INVITE_ID_LENGTH; i++) id += ALPHABET[randomInt(ALPHABET.length)];
  return id;
}

export interface NewInvite {
  readonly kind: InviteKind;
  readonly roomId: string;
  readonly createdBy: string;
  readonly expiresAt: Date;
  readonly matchId?: string;
  readonly seat?: number;
}

export async function createInvite(db: Db, input: NewInvite): Promise<string> {
  const id = newInviteId();
  await db.insert(invites).values({
    id,
    kind: input.kind,
    roomId: input.roomId,
    createdBy: input.createdBy,
    expiresAt: input.expiresAt,
    matchId: input.matchId ?? null,
    seat: input.seat ?? null,
  });
  return id;
}

export interface LiveInvite {
  readonly id: string;
  readonly kind: InviteKind;
  readonly roomId: string;
  readonly matchId: string | null;
  readonly seat: number | null;
  readonly createdBy: string;
}

/** An invite that has not expired and was not used; null otherwise (unknown, expired or used read the same). */
export async function liveInvite(db: Db, id: string, now: Date): Promise<LiveInvite | null> {
  if (!INVITE_ID.test(id)) return null;
  const [row] = await db
    .select({
      id: invites.id,
      kind: invites.kind,
      roomId: invites.roomId,
      matchId: invites.matchId,
      seat: invites.seat,
      createdBy: invites.createdBy,
    })
    .from(invites)
    .where(and(eq(invites.id, id), gt(invites.expiresAt, now), isNull(invites.usedAt)));
  return row ?? null;
}
