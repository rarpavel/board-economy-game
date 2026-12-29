/**
 * Spec §25 З910: brings the stored field achievements up to the player's match results and grants the rewards. Counted
 * from the results every time, so matches from before the achievements (or before a new field joined them) count too.
 */
import { and, eq, like } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { userAchievements } from '../db/schema.ts';
import { setCount } from './achievements-store.ts';
import { fieldCounts, fieldsPlayed } from './field-history.ts';

/**
 * Returns the ids unlocked now; with `matchId` only those that match itself completed, for its results screen. Writes
 * only what changed, each time in one transaction: an unlock never stays without its reward.
 */
export async function syncFieldAchievements(
  db: Pick<Db, 'select' | 'transaction'>,
  userId: string,
  now: Date,
  matchId?: string,
): Promise<string[]> {
  const counts = fieldCounts(await fieldsPlayed(db, userId)).filter((c) => c.count > 0);
  if (counts.length === 0) return [];
  const stored = await db
    .select()
    .from(userAchievements)
    .where(and(eq(userAchievements.userId, userId), like(userAchievements.achId, 'F%')));
  const due = counts.filter((c) => {
    const s = stored.find((r) => r.achId === c.id);
    return (s?.count ?? 0) < c.count || (c.count >= c.target && s?.unlockedAt == null);
  });
  if (due.length === 0) return [];
  const unlocked = await db.transaction(async (tx) => {
    const ids: string[] = [];
    for (const c of due)
      if (await setCount(tx, userId, c.id, c.count, c.target, now)) ids.push(c.id);
    return ids;
  });
  if (matchId === undefined || unlocked.length === 0) return unlocked;
  const before = fieldCounts(await fieldsPlayed(db, userId, matchId));
  return unlocked.filter((id) => before.some((c) => c.id === id && c.count < c.target));
}
