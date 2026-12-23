/**
 * Scenario audit r1 group 3 L2: the public names of a restored match's seat users, read from the DB, so a player who
 * has not come back after a restart is shown by nick, not «Гравець 3». The same rules as a join (`onAuth`): a 13–17
 * player's nick stays hidden (D191), and an
 * account waiting for its deletion (#109, which cannot join) is left unnamed.
 */
import { inArray } from 'drizzle-orm';
import { isDeleting } from './accounts/deleting.ts';
import { isMinor } from './accounts/minor.ts';
import type { Db } from './db/client.ts';
import { users } from './db/schema.ts';

export interface Person {
  readonly nick: string | null;
  readonly tag: number | null;
}

export async function peopleOf(
  db: Db,
  userIds: readonly string[],
  now: Date,
): Promise<Map<string, Person>> {
  const out = new Map<string, Person>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({
      id: users.id,
      nick: users.nick,
      tag: users.tag,
      minorUntil: users.minorUntil,
      deletionAt: users.deletionAt,
    })
    .from(users)
    .where(inArray(users.id, [...userIds]));
  for (const r of rows) {
    if (isDeleting(r)) continue;
    out.set(r.id, { nick: isMinor(r, now) ? null : r.nick, tag: r.tag ?? null });
  }
  return out;
}
