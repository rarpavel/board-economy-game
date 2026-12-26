/**
 * Scenario audit r1 group 3 L2: the public names of a restored match's seat users, read from the DB, so a player who
 * has not come back after a restart is shown by nick, not «Гравець 3». The same rules as a join (`onAuth`): a 13–17
 * player's nick stays hidden behind the alias they have in this match (D191, D431), and an
 * account waiting for its deletion (#109, which cannot join) is left unnamed.
 */
import { inArray } from 'drizzle-orm';
import { isDeleting } from './accounts/deleting.ts';
import { aliasLocale, minorAlias } from './accounts/minor-alias.ts';
import { isMinor } from './accounts/minor.ts';
import type { Db } from './db/client.ts';
import { users } from './db/schema.ts';

export interface Person {
  readonly nick: string | null;
  readonly tag: number | null;
}

/** D431: the alias has a tag only when the player has one, so the tag tells nothing either. */
function aliased(a: { nick: string; tag: number }, tag: number | null): Person {
  return { nick: a.nick, tag: tag === null ? null : a.tag };
}

export async function peopleOf(
  db: Db,
  userIds: readonly string[],
  now: Date,
  /** The match: a 13–17 player gets the alias they have in it (D431). */
  scope: string,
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
    out.set(
      r.id,
      isMinor(r, now)
        ? aliased(minorAlias(r.id, scope, aliasLocale(r.nick)), r.tag)
        : { nick: r.nick, tag: r.tag ?? null },
    );
  }
  return out;
}
