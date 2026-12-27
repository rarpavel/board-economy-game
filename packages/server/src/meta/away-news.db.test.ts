/**
 * Backlog D09 and C09 on Postgres (spec §25 З457, З456): `heldElsewhere` tells that a live match another machine owns
 * still holds the user's seat (the hub asks again a while); `cancelledByUpdateOf` tells the user's match closed without
 * a result (C09 stopped by an update, C18 nobody played, З458), only when newer than the last result and within a day.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { createMatch, finishMatch, heldElsewhere, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { snapshots, users } from '../db/schema.ts';
import { CANCELLED_MAX_AGE_MS, cancelledByUpdateOf } from './last-result.ts';

const OLD = 'm-away-old';
const NEW = 'm-away-new';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function account(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: false,
  });
  return id;
}

/** A started match of `user` (seat 0) and a bot, owned by `owner`, of rules `engine`. */
async function started(user: string, owner: string, engine: string): Promise<string> {
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 2,
    settings: { seats: 2, limitMin: 40 },
    ownerMachine: owner,
    leaseUntil: new Date(Date.now() + 60_000),
    engineVersion: engine,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
  });
  await startMatch(
    h.db,
    id,
    [
      { seat: 0, userId: user, tokenHash: null, botLevel: null },
      { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    new Date(),
  );
  return id;
}

describe('a live match on another machine (D09)', () => {
  it('holds the seat for the other machine, not for its own; ended, it holds nothing', async () => {
    const u = await account();
    const id = await started(u, OLD, ENGINE_VERSION);
    expect(await heldElsewhere(h.db, u, NEW)).toBe(true);
    expect(await heldElsewhere(h.db, u, OLD)).toBe(false);
    expect(await heldElsewhere(h.db, await account(), NEW)).toBe(false);
    await finishMatch(h.db, id, OLD, 'abandoned', new Date());
    expect(await heldElsewhere(h.db, u, NEW)).toBe(false);
  });
});

describe('a match an update stopped (C09)', () => {
  it('is told for another rules version, not for an abandoned match of these rules', async () => {
    const u = await account();
    const same = await started(u, OLD, ENGINE_VERSION);
    await finishMatch(h.db, same, OLD, 'abandoned', new Date());
    expect(await cancelledByUpdateOf(h.db, u, new Date(), null)).toBeNull();
    const other = await started(u, OLD, `${ENGINE_VERSION}-other`);
    await finishMatch(h.db, other, OLD, 'abandoned', new Date());
    expect(await cancelledByUpdateOf(h.db, u, new Date(), null)).toEqual({
      matchId: other,
      why: 'update',
    });
    // Not for a stranger.
    expect(await cancelledByUpdateOf(h.db, await account(), new Date(), null)).toBeNull();
  });

  it('only when newer than the last result and within a day', async () => {
    const u = await account();
    const other = await started(u, OLD, `${ENGINE_VERSION}-other`);
    const at = new Date();
    await finishMatch(h.db, other, OLD, 'abandoned', at);
    expect(await cancelledByUpdateOf(h.db, u, new Date(), new Date(at.getTime() + 1))).toBeNull();
    expect(await cancelledByUpdateOf(h.db, u, new Date(), new Date(at.getTime() - 1000))).toEqual({
      matchId: other,
      why: 'update',
    });
    const later = new Date(at.getTime() + CANCELLED_MAX_AGE_MS + 60_000);
    expect(await cancelledByUpdateOf(h.db, u, later, null)).toBeNull();
  });

  it('a match the room ended with no person playing is told as idle (C18), whatever its rules version', async () => {
    for (const engine of [ENGINE_VERSION, `${ENGINE_VERSION}-other`]) {
      const u = await account();
      const idle = await started(u, OLD, engine);
      await h.db
        .insert(snapshots)
        .values({ matchId: idle, seq: 9, state: { status: 'finished' }, room: { v: 1 } });
      await finishMatch(h.db, idle, OLD, 'abandoned', new Date());
      expect(await cancelledByUpdateOf(h.db, u, new Date(), null)).toEqual({
        matchId: idle,
        why: 'idle',
      });
    }
  });

  it('a seat left with «Вийти» is no news', async () => {
    const u = await account();
    const idle = await started(u, OLD, ENGINE_VERSION);
    await h.db
      .insert(snapshots)
      .values({ matchId: idle, seq: 9, state: { status: 'finished' }, room: { v: 1 } });
    await finishMatch(h.db, idle, OLD, 'abandoned', new Date(), [
      { seat: 0, total: 0, substituted: 0, leftSeq: 3 },
    ]);
    expect(await cancelledByUpdateOf(h.db, u, new Date(), null)).toBeNull();
  });
});
