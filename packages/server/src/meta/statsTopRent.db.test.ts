/** З651 on Postgres: `statsOf` gives the largest single rent over the player's matches; older facts have none. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, matches } from '../db/schema.ts';
import { statsOf } from './stats.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

/** A finished match of `user` with these facts; `zero` = why it gave no XP. */
async function match(user: string, facts: object, zero: string | null = null): Promise<void> {
  const id = randomUUID();
  const finishedAt = new Date();
  await h.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: 'm-top-rent',
    leaseUntil: finishedAt,
    engineVersion: 'test',
    serverBuild: 'test',
    protocolVersion: 1,
    seats: 4,
    settings: {},
    finishedAt,
  });
  await h.db.insert(matchResults).values({
    matchId: id,
    seat: 0,
    userId: user,
    place: 2,
    xp: 0,
    xpBreakdown: { zero },
    countedWin: false,
    countedProgress: false,
    leagueEligible: false,
    finishedAt,
    facts,
  });
}
const got = (amount: number) => ({ rentGot: { round: 3, cell: 4, amount, other: 1 } });

it('the largest over roles and matches; matches without amounts and left ones do not count', async () => {
  const me = randomUUID();
  await match(me, { role: 'logist', rentReceived: 2 });
  expect(await statsOf(h.db, me)).not.toHaveProperty('topRent');
  await match(me, { role: 'logist', rentReceived: 0, story: { rentGot: null } });
  expect(await statsOf(h.db, me)).not.toHaveProperty('topRent');
  await match(me, { role: 'logist', rentReceived: 2, story: got(96) });
  await match(me, { role: 'builder', rentReceived: 1, story: got(384) });
  await match(me, { role: 'logist', rentReceived: 1, story: got(900) }, 'leave');
  await match(randomUUID(), { role: 'logist', rentReceived: 1, story: got(1000) });
  expect(await statsOf(h.db, me)).toMatchObject({ matches: 4, rents: 5, topRent: 384 });
});
