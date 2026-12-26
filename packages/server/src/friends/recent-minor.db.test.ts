/**
 * Safety audit r2 H3 (D336) on Postgres: a 13–17 player's nick and tag, hidden in the room (D191), stay hidden in
 * «Нещодавні гравці» after the match, behind the alias they had in it (D431); «Додати» and the menu still work by `userId`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matches, matchSeats, users } from '../db/schema.ts';
import { aliasLocale, minorAlias } from '../accounts/minor-alias.ts';
import { recentPlayers } from './friends.ts';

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

it('a 13–17 player comes with the alias of that match, not nick and tag; an adult and a former minor keep theirs', async () => {
  const me = await user();
  const teen = await user(new Date('2029-01-01T00:00:00Z'));
  const grown = await user(new Date('2027-01-01T00:00:00Z'));
  const adult = await user();
  const matchId = randomUUID();
  await h.db.insert(matches).values({
    id: matchId,
    status: 'finished',
    ownerMachine: 'm',
    leaseUntil: NOW,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: 4,
    settings: {},
    startedAt: NOW,
    finishedAt: NOW,
  });
  await h.db
    .insert(matchSeats)
    .values([me, teen, grown, adult].map((userId, seat) => ({ matchId, seat, userId })));

  const list = await recentPlayers(h.db, me, NOW);
  const byId = new Map(list.map((p) => [p.userId, p]));
  const alias = minorAlias(teen, matchId, aliasLocale(`p${teen.slice(0, 4)}`));
  expect(alias.nick).not.toBe(`p${teen.slice(0, 4)}`);
  expect(byId.get(teen)).toEqual({ userId: teen, ...alias, matchId });
  expect(byId.get(grown)?.nick).not.toBeNull();
  expect(byId.get(adult)?.tag).toBe(42);
});
