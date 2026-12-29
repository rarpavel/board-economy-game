/**
 * #119: entitlements (D72, ADR 0005), «Хочу цей скін» (D71), skin trials and the showcase offer (D76, D208).
 * Rewards (#112) and later purchases (#129) all grant through `grant`; a refund revokes and keeps the row.
 */
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import type { Tx } from '../accounts/delete.ts';
import { entitlements, skinTrialTokens, skinTrials, skinWants, users } from '../db/schema.ts';
import { dayKey } from '../meta/time.ts';
import type { Catalogue } from './catalogue.ts';

export type EntitlementSource = 'base' | 'level' | 'achievement' | 'purchase' | 'grant';
export type EntitlementPlatform = 'server' | 'web' | 'ios' | 'android' | 'steam';

/** D208: «Спробувати з ботами» 3 times per skin per local day. */
export const TRIALS_PER_DAY = 3;
/** A trial token is for starting the match now, not for keeping. */
export const TRIAL_TOKEN_TTL_MS = 10 * 60_000;
/** D76: the results-screen showcase offer at most once a week. */
export const SHOWCASE_OFFER_EVERY_MS = 7 * 24 * 60 * 60_000;

const isUniqueViolation = (e: unknown): boolean =>
  (e as { cause?: { code?: string } }).cause?.code === '23505';

export interface GrantInput {
  readonly userId: string;
  readonly itemId: string;
  readonly source: EntitlementSource;
  readonly platform: EntitlementPlatform;
  /** Store transaction id of a purchase; one grant per transaction. */
  readonly transactionId?: string | null;
}

/** Grants an item; `owned` when the user already has it active, `duplicate` for a store transaction seen before. */
export async function grant(
  db: Db | Tx,
  input: GrantInput,
  now: Date,
): Promise<'granted' | 'owned' | 'duplicate'> {
  try {
    const rows = await db
      .insert(entitlements)
      .values({
        userId: input.userId,
        itemId: input.itemId,
        source: input.source,
        platform: input.platform,
        transactionId: input.transactionId ?? null,
        createdAt: now,
      })
      .onConflictDoNothing({
        target: [entitlements.userId, entitlements.itemId],
        where: sql`${entitlements.status} = 'active'`,
      })
      .returning({ id: entitlements.id });
    return rows.length > 0 ? 'granted' : 'owned';
  } catch (e) {
    if (isUniqueViolation(e)) return 'duplicate';
    throw e;
  }
}

/** D72: a refund or chargeback confirmed by the store revokes the grant of that transaction; the row stays. */
export async function revoke(
  db: Db | Tx,
  platform: EntitlementPlatform,
  transactionId: string,
  reason: string,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(entitlements)
    .set({ status: 'revoked', revokedAt: now, revokeReason: reason })
    .where(
      and(
        eq(entitlements.platform, platform),
        eq(entitlements.transactionId, transactionId),
        eq(entitlements.status, 'active'),
      ),
    )
    .returning({ id: entitlements.id });
  return rows.length > 0;
}

/** Scenario audit g6 H2-H1: how long «Скіни» says a purchase was refunded. */
export const REFUNDED_SHOWN_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Purchases refunded (or charged back) in the last 30 days that the user does not own again: «Скіни» says the item
 * went away because the money went back, instead of letting it vanish without a word.
 */
export async function refundedItems(db: Db, userId: string, now: Date): Promise<string[]> {
  return refundedOf(await itemRows(db, userId), now);
}

export function refundedOf(rows: readonly ItemRow[], now: Date): string[] {
  const since = now.getTime() - REFUNDED_SHOWN_MS;
  const owned = new Set(activeOf(rows));
  const refunded = rows.filter(
    (r) =>
      r.source === 'purchase' &&
      r.status === 'revoked' &&
      r.revokedAt !== null &&
      r.revokedAt.getTime() >= since &&
      !owned.has(r.itemId),
  );
  return [...new Set(refunded.map((r) => r.itemId))].sort();
}

export interface ItemRow {
  readonly itemId: string;
  readonly source: string;
  readonly status: string;
  readonly revokedAt: Date | null;
}

/** Every grant of the user, active and revoked, in one read (`GET /api/items`, З870). */
export async function itemRows(db: Db, userId: string): Promise<ItemRow[]> {
  return db
    .select({
      itemId: entitlements.itemId,
      source: entitlements.source,
      status: entitlements.status,
      revokedAt: entitlements.revokedAt,
    })
    .from(entitlements)
    .where(eq(entitlements.userId, userId));
}

export const activeOf = (rows: readonly ItemRow[]): string[] =>
  rows
    .filter((r) => r.status === 'active')
    .map((r) => r.itemId)
    .sort();

/** Active items of the user (free items are owned by everyone and not listed). */
export async function ownedItems(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ itemId: entitlements.itemId })
    .from(entitlements)
    .where(and(eq(entitlements.userId, userId), eq(entitlements.status, 'active')));
  return rows.map((r) => r.itemId).sort();
}

export async function owns(
  db: Db,
  catalogue: Catalogue,
  userId: string,
  itemId: string,
): Promise<boolean> {
  if (catalogue.get(itemId)?.free === true) return true;
  const [row] = await db
    .select({ id: entitlements.id })
    .from(entitlements)
    .where(
      and(
        eq(entitlements.userId, userId),
        eq(entitlements.itemId, itemId),
        eq(entitlements.status, 'active'),
      ),
    );
  return row !== undefined;
}

export type WantResult = 'wanted' | 'unknown' | 'owned';

/** D71: idempotent; the row is product data (button state across devices), kept without analytics consent. */
export async function want(
  db: Db,
  catalogue: Catalogue,
  userId: string,
  itemId: string,
  now: Date,
): Promise<WantResult> {
  // «Хочу цей скін» and the trial are for skins only (rewards are earned, not wanted).
  if (catalogue.get(itemId)?.class !== 'skin') return 'unknown';
  if (await owns(db, catalogue, userId, itemId)) return 'owned';
  await db.insert(skinWants).values({ userId, itemId, createdAt: now }).onConflictDoNothing();
  return 'wanted';
}

export async function wantedItems(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ itemId: skinWants.itemId })
    .from(skinWants)
    .where(eq(skinWants.userId, userId));
  return rows.map((r) => r.itemId).sort();
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export type TrialResult =
  | { readonly token: string; readonly left: number }
  | { readonly refused: 'unknown' | 'owned' | 'limit' };

/**
 * D76, D208: a single-use token for one solo bots match with a skin the user does not own, 3 per skin per local
 * day (the user's time zone, #109). The count and the token go in one transaction.
 */
export async function issueTrial(
  db: Db,
  catalogue: Catalogue,
  userId: string,
  itemId: string,
  now: Date,
): Promise<TrialResult> {
  if (catalogue.get(itemId)?.class !== 'skin') return { refused: 'unknown' };
  if (await owns(db, catalogue, userId, itemId)) return { refused: 'owned' };
  const [u] = await db.select({ timeZone: users.timeZone }).from(users).where(eq(users.id, userId));
  const day = dayKey(now, u?.timeZone ?? null);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(skinTrials)
      .values({ userId, itemId, day, count: 1 })
      .onConflictDoUpdate({
        target: [skinTrials.userId, skinTrials.itemId, skinTrials.day],
        set: { count: sql`${skinTrials.count} + 1` },
        setWhere: lt(skinTrials.count, TRIALS_PER_DAY),
      })
      .returning({ count: skinTrials.count });
    if (row === undefined) return { refused: 'limit' as const };
    const token = randomBytes(24).toString('base64url');
    await tx.insert(skinTrialTokens).values({
      tokenHash: hashToken(token),
      userId,
      itemId,
      createdAt: now,
      expiresAt: new Date(now.getTime() + TRIAL_TOKEN_TTL_MS),
    });
    return { token, left: TRIALS_PER_DAY - row.count };
  });
}

/**
 * The room's side (decision 6): a non-owned skin is accepted only with an unused, unexpired token of this user and
 * item; using it spends it.
 */
export async function useTrial(
  db: Db,
  userId: string,
  itemId: string,
  token: string,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(skinTrialTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(skinTrialTokens.tokenHash, hashToken(token)),
        eq(skinTrialTokens.userId, userId),
        eq(skinTrialTokens.itemId, itemId),
        isNull(skinTrialTokens.usedAt),
        gt(skinTrialTokens.expiresAt, now),
      ),
    )
    .returning({ tokenHash: skinTrialTokens.tokenHash });
  return rows.length > 0;
}

/** D76: the results offer at most once a week per user; takes the slot when it is free. Never for 13–17 (caller). */
export async function takeShowcaseOffer(db: Db, userId: string, now: Date): Promise<boolean> {
  const rows = await db
    .update(users)
    .set({ showcaseOfferAt: now })
    .where(
      and(
        eq(users.id, userId),
        or(
          isNull(users.showcaseOfferAt),
          lt(users.showcaseOfferAt, new Date(now.getTime() - SHOWCASE_OFFER_EVERY_MS)),
        ),
      ),
    )
    .returning({ id: users.id });
  return rows.length > 0;
}
