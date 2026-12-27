/**
 * Scenario audit r4 group 5 H-1 (D438) on Postgres: a rematch row keeps the alias scope of the match it followed
 * (`matches.alias_scope`), so «Нещодавні гравці» and a restored room name a 13–17 player as the rematch did.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { createMatch, loadForRecovery } from '../db/matches-repo.ts';
import { matches, matchSeats, users } from '../db/schema.ts';
import { aliasLocale, minorAlias } from '../accounts/minor-alias.ts';
import { recentPlayers } from './friends.ts';
import { eq } from 'drizzle-orm';

const NOW = new Date('2027-04-03T10:00:00Z');
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(minorUntil: Date | null = null): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    tag: 42,
    minorUntil,
  });
  return id;
}

it('the scope is stored with the rematch, read back for a restore and used by «Нещодавні гравці»', async () => {
  const me = await user();
  const teen = await user(new Date('2029-01-01T00:00:00Z'));
  const first = randomUUID();
  const rematch = randomUUID();
  await createMatch(h.db, {
    id: rematch,
    code: null,
    seats: 2,
    settings: {},
    ownerMachine: 'm',
    leaseUntil: NOW,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    aliasScope: first,
  });
  expect((await loadForRecovery(h.db, rematch))?.match.aliasScope).toBe(first);
  await h.db
    .update(matches)
    .set({ status: 'finished', startedAt: NOW, finishedAt: NOW })
    .where(eq(matches.id, rematch));
  await h.db
    .insert(matchSeats)
    .values([me, teen].map((userId, seat) => ({ matchId: rematch, seat, userId })));

  const [p] = await recentPlayers(h.db, me, NOW);
  expect(p?.nick).toBe(minorAlias(teen, first, aliasLocale(`p${teen.slice(0, 4)}`)).nick);
});
