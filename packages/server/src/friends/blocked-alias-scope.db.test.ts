/**
 * Code security audit r4 L2 (spec §25 З378, D638) on Postgres: «Заблоковані» names a 13–17 player by the alias the
 * blocker saw in the match or room the block came from, not by a name of its own (an adult's name is one everywhere,
 * so a second name would tell the age).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { aliasLocale, minorAlias } from '../accounts/minor-alias.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matches, matchSeats, users } from '../db/schema.ts';
import { block, blockedOf } from './friends.ts';

const T0 = new Date('2027-04-04T10:00:00Z');
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(nick: string, minor = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: nick,
    email: `${id}@example.invalid`,
    nick,
    tag: 7,
    minorUntil: minor ? new Date(T0.getTime() + 365 * 86_400_000) : null,
  });
  return id;
}

/** A match both sat in, created at `at`; `aliasScope` as a rematch stores it (D438). */
async function shared(
  a: string,
  b: string,
  at: Date,
  aliasScope: string | null = null,
): Promise<string> {
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: 'm',
    leaseUntil: at,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: 2,
    settings: {},
    createdAt: at,
    startedAt: at,
    finishedAt: at,
    aliasScope,
  });
  await h.db
    .insert(matchSeats)
    .values([a, b].map((userId, seat) => ({ matchId: id, seat, userId })));
  return id;
}

const aliasOf = (id: string, scope: string): string =>
  minorAlias(id, scope, aliasLocale('Підліток')).nick;

it('a block by user id lists the alias of the latest match both sat in', async () => {
  const me = await user('Я');
  const teen = await user('Підліток', true);
  await shared(me, teen, new Date(T0.getTime() - 2 * 86_400_000));
  const latest = await shared(me, teen, new Date(T0.getTime() - 86_400_000));
  await block(h.db, me, teen, T0);
  const [row] = await blockedOf(h.db, me, T0);
  expect(row?.nick).toBe(aliasOf(teen, latest));
});

it('after a rematch the alias is the one the rematch showed (its scope is the first match)', async () => {
  const me = await user('Я');
  const teen = await user('Підліток', true);
  const first = await shared(me, teen, new Date(T0.getTime() - 2 * 86_400_000));
  await shared(me, teen, new Date(T0.getTime() - 86_400_000), first);
  await block(h.db, me, teen, T0);
  expect((await blockedOf(h.db, me, T0))[0]?.nick).toBe(aliasOf(teen, first));
});

it('a block from a waiting room keeps that room’s alias', async () => {
  const me = await user('Я');
  const teen = await user('Підліток', true);
  const room = randomUUID();
  await block(h.db, me, teen, T0, room);
  expect((await blockedOf(h.db, me, T0))[0]?.nick).toBe(aliasOf(teen, room));
});
