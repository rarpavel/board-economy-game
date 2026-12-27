/**
 * Safety audit r3 M1 follow-up (D430, D341) on Postgres: a guest that never played is deleted through the same
 * registry as an account, so a closed report keeps no nick of them, whichever path deletes them.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { deleteStaleGuests, GUEST_TTL_MS } from '../auth/guest-cleanup.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { reports, users } from '../db/schema.ts';
import { RULES } from './rules.ts';

const CREATED = new Date('2028-06-01T00:00:00Z');
const LATER = new Date(CREATED.getTime() + GUEST_TTL_MS + 1);
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(isAnonymous: boolean): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: 'Лис',
    isAnonymous,
    createdAt: CREATED,
  });
  return id;
}

/** A closed and an open report on `target`. */
async function reportsOn(target: string): Promise<{ closed: string; open: string }> {
  const reporter = await user(false);
  const rows = await h.db
    .insert(reports)
    .values([
      {
        reporter,
        targetUser: target,
        kind: 'nick',
        targetNick: 'Поганий Нік',
        status: 'dismissed',
        closedAt: CREATED,
      },
      { reporter, targetUser: target, kind: 'nick', targetNick: 'Поганий Нік' },
    ])
    .returning({ id: reports.id });
  return { closed: rows[0]?.id ?? '', open: rows[1]?.id ?? '' };
}

async function nickOf(id: string): Promise<string | undefined> {
  const [r] = await h.db
    .select({ nick: reports.targetNick })
    .from(reports)
    .where(eq(reports.id, id));
  return r?.nick;
}

it.each(['cleanup', 'retention rule'] as const)(
  'a stale guest deleted by the %s leaves no nick in a closed report',
  async (path) => {
    const guest = await user(true);
    const r = await reportsOn(guest);
    if (path === 'cleanup') expect(await deleteStaleGuests(h.db, LATER)).toBeGreaterThanOrEqual(1);
    else await RULES.find((x) => x.name === 'guestsWithoutMatches')?.deleteBatch(h.db, LATER, 1000);
    expect(await h.db.select().from(users).where(eq(users.id, guest))).toEqual([]);
    expect(await nickOf(r.closed)).toBe('');
    // As for an account: an open report keeps the nick for the decision (D430).
    expect(await nickOf(r.open)).toBe('Поганий Нік');
  },
);
