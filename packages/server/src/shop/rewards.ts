/**
 * #112 decision 3: reaching a level grants its rewards exactly once and forever (never revoked, D72). Granting
 * every reward up to the level (not only the new ones) makes reruns and merges idempotent; `healLevelRewards` covers
 * players who levelled up before #112.
 */
import { levelRewardsBetween } from '@rollisle/skins';
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { eq } from 'drizzle-orm';
import { entitlements, userProgress } from '../db/schema.ts';
import { activeOf, itemRows, type ItemRow } from './entitlements.ts';
import { progressOf, type ProgressView } from '../meta/levels.ts';

/** Inserts the level rewards of levels 2…`level` that the user lacks; returns how many were new. */
export async function grantLevelRewards(
  db: Pick<Db, 'insert'>,
  userId: string,
  level: number,
): Promise<number> {
  const items = levelRewardsBetween(1, level);
  if (items.length === 0) return 0;
  const rows = await db
    .insert(entitlements)
    .values(items.map((i) => ({ userId, itemId: i.id, source: 'level', platform: 'server' })))
    .onConflictDoNothing({
      target: [entitlements.userId, entitlements.itemId],
      where: sql`${entitlements.status} = 'active'`,
    })
    .returning({ id: entitlements.id });
  return rows.length;
}

/**
 * Grants what the user's current level should have brought: players who levelled up before #112 shipped, or whose
 * grant was lost, get their rewards the next time they look at their items or appearance.
 */
export async function healLevelRewards(db: Db, userId: string): Promise<void> {
  await healedItemRows(db, userId);
}

/**
 * `healLevelRewards`, answering with the user's grants. З870: the insert runs only when a reward is missing: almost
 * never, while «Скіни» and the hub ask for the items on every visit.
 */
export async function healedItemRows(db: Db, userId: string): Promise<ItemRow[]> {
  const [progress, rows] = await Promise.all([
    db
      .select({ level: userProgress.level })
      .from(userProgress)
      .where(eq(userProgress.userId, userId)),
    itemRows(db, userId),
  ]);
  const level = progress[0]?.level ?? 1;
  const owned = new Set(activeOf(rows));
  if (levelRewardsBetween(1, level).every((i) => owned.has(i.id))) return rows;
  await grantLevelRewards(db, userId, level);
  return itemRows(db, userId);
}

/** The level view of «Профіль» (`GET /api/profile/progress`): a user without a progress row is at level 1. */
export async function progressView(db: Db, userId: string): Promise<ProgressView> {
  const [p] = await db
    .select({ xpTotal: userProgress.xpTotal })
    .from(userProgress)
    .where(eq(userProgress.userId, userId));
  return progressOf(p?.xpTotal ?? 0);
}
