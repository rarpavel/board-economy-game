/** Network audit r2 N1 against a real Postgres (`test:db`): which other machines hold a match in play of a user. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import {
  createMatch,
  finishMatch,
  ownersOfUserMatches,
  startMatch,
  type NewMatch,
} from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';

let h: DbHandle;
const T0 = new Date('2026-12-23T12:00:00Z');

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function started(owner: string, userId: string, leaseMs = 10_000): Promise<string> {
  const m: NewMatch = {
    id: randomUUID(),
    code: null,
    seats: 2,
    settings: { seats: 2, limitMin: 60 },
    ownerMachine: owner,
    leaseUntil: new Date(T0.getTime() + leaseMs),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'dev',
    protocolVersion: PROTOCOL_VERSION,
  };
  await createMatch(h.db, m);
  await startMatch(
    h.db,
    m.id,
    [
      { seat: 0, userId, tokenHash: null, botLevel: null },
      { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    T0,
  );
  return m.id;
}

describe('ownersOfUserMatches', () => {
  it('names the other live machine that holds the user’s match in play, never this one', async () => {
    const user = `u-${randomUUID()}`;
    await started('server-a', user);
    await started('server-b', user);
    expect(await ownersOfUserMatches(h.db, user, 'server-b', T0)).toEqual(['server-a']);
    expect(await ownersOfUserMatches(h.db, user, 'server-c', T0)).toEqual(
      expect.arrayContaining(['server-a', 'server-b']),
    );
  });

  it('leaves out finished matches, lapsed leases and other users', async () => {
    const user = `u-${randomUUID()}`;
    const done = await started('server-a', user);
    await finishMatch(h.db, done, 'server-a', 'finished', T0);
    await started('server-a', user, -1);
    await started('server-a', `u-${randomUUID()}`);
    expect(await ownersOfUserMatches(h.db, user, 'server-b', T0)).toEqual([]);
  });
});
