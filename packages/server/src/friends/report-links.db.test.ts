/**
 * Safety audit r1 M1 (D322) on Postgres: the open-report list says who reported and whether the reporter has a link
 * to the target (a shared match, a friend request, a friendship), and groups the reports by target.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { eq } from 'drizzle-orm';
import { friendRequests, friendships, matches, matchSeats, users } from '../db/schema.ts';
import { report } from './friends.ts';
import { groupByTarget, openReports } from './moderation.ts';

const NOW = new Date('2027-04-03T10:00:00Z');
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: `p${id.slice(0, 4)}` });
  return id;
}

async function played(...ids: string[]): Promise<void> {
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: 'm',
    leaseUntil: NOW,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: ids.length,
    settings: {},
    startedAt: NOW,
    finishedAt: NOW,
  });
  await h.db.insert(matchSeats).values(ids.map((userId, seat) => ({ matchId: id, seat, userId })));
}

it('reports from strangers are kept but marked; the target with linked reporters comes first', async () => {
  const [target, other, mate, requester] = [await user(), await user(), await user(), await user()];
  const strangers = [await user(), await user(), await user()];
  await played(mate, target);
  await h.db.insert(friendRequests).values({
    fromUser: requester,
    toUser: target,
    source: 'code',
    createdAt: NOW,
    expiresAt: NOW,
  });
  for (const s of strangers) await report(h.db, s, other, 'nick', null, NOW);
  await report(h.db, mate, target, 'behavior', null, NOW);
  await report(h.db, requester, target, 'request', null, NOW);
  await report(h.db, strangers[0] ?? '', target, 'nick', null, NOW);

  const mine = (await openReports(h.db)).filter(
    (r) => r.targetUser === target || r.targetUser === other,
  );
  const byReporter = new Map(
    mine.filter((r) => r.targetUser === target).map((r) => [r.reporter, r.linked]),
  );
  expect(byReporter).toEqual(
    new Map([
      [mate, true],
      [requester, true],
      [strangers[0], false],
    ]),
  );
  const groups = groupByTarget(mine);
  expect(groups.map((g) => [g.targetUser, g.reporters, g.linkedReporters])).toEqual([
    [target, 3, 2],
    [other, 3, 0],
  ]);
});

it('a friendship and a request from the target count as links; a deleted reporter has none', async () => {
  const [target, friend, asked, gone] = [await user(), await user(), await user(), await user()];
  const [userLo, userHi] = friend < target ? [friend, target] : [target, friend];
  await h.db.insert(friendships).values({ userLo, userHi, since: NOW });
  await h.db.insert(friendRequests).values({
    fromUser: target,
    toUser: asked,
    source: 'code',
    createdAt: NOW,
    expiresAt: NOW,
  });
  await played(gone, target);
  await report(h.db, friend, target, 'behavior', null, NOW);
  await report(h.db, asked, target, 'request', null, NOW);
  await report(h.db, gone, target, 'nick', null, NOW);
  await h.db.delete(users).where(eq(users.id, gone));

  const mine = (await openReports(h.db)).filter((r) => r.targetUser === target);
  expect(new Map(mine.map((r) => [r.reporter, r.linked]))).toEqual(
    new Map([
      [friend, true],
      [asked, true],
      [null, false],
    ]),
  );
});
