/**
 * #112 decision 3: reaching a level grants its rewards exactly once and forever (never revoked, D72). Granting
 * every reward up to the level (not only the new ones) makes a rerun, a merge or a missed grant heal itself.
 */
import { levelRewardsBetween } from '@rollisle/skins';
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { entitlements } from '../db/schema.ts';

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
