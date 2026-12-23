/**
 * Scenario audit r1 group 4 H6: «Додати в друзі» from the player card during a match. The server refused it until the
 * match finished (`notShared`) and the button just vanished, so the request never reached the other person.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchSeats, matches, users } from '../db/schema.ts';
import { incomingOf, sendRequest } from './friends.ts';

const MIN = 60_000;
const T0 = new Date('2027-03-01T12:00:00Z');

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
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: true,
  });
  return id;
}

async function match(
  ids: readonly string[],
  status: 'playing' | 'paused' | 'abandoned',
): Promise<string> {
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status,
    ownerMachine: 'm',
    leaseUntil: T0,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: ids.length,
    settings: {},
    startedAt: new Date(T0.getTime() - 5 * MIN),
    finishedAt: null,
  });
  await h.db.insert(matchSeats).values(ids.map((userId, seat) => ({ matchId: id, seat, userId })));
  return id;
}

const req = (from: string, to: string, matchId: string) =>
  sendRequest(h.db, from, { source: 'after_game', toUserId: to, matchId }, T0);

describe('a friend request during the match (scenario audit r1 group 4 H6)', () => {
  it('goes from a running or paused match to a person seated in it', async () => {
    for (const status of ['playing', 'paused'] as const) {
      const a = await user();
      const b = await user();
      const m = await match([a, b], status);
      expect(await req(a, b, m)).toEqual({ ok: 'sent' });
      const incoming = await incomingOf(h.db, b, T0);
      expect(incoming.map((r) => r.fromUserId)).toEqual([a]);
    }
  });

  it('is still refused for a person not seated there, for oneself and for an abandoned match', async () => {
    const a = await user();
    const b = await user();
    const c = await user();
    const live = await match([a, b], 'playing');
    expect(await req(a, c, live)).toEqual({ refused: 'notShared' });
    expect(await req(a, a, live)).toEqual({ refused: 'notShared' });
    const dead = await match([a, c], 'abandoned');
    expect(await req(a, c, dead)).toEqual({ refused: 'notShared' });
  });
});
