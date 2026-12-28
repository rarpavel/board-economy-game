/**
 * Backlog C15, D08 on Postgres (spec §25 З459): `endRowById` tells whether a match ever started, so `endedForGood`
 * says «over» for a finished or started-and-abandoned match and not for a waiting room closed without a start.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import {
  abandonWaiting,
  createMatch,
  endRowById,
  finishMatch,
  startMatch,
} from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { endedForGood } from './routing.ts';

const SELF = 'm-ended-self';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function waiting(): Promise<string> {
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 2,
    settings: { seats: 2, limitMin: 40 },
    ownerMachine: SELF,
    leaseUntil: new Date(Date.now() + 60_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
  });
  return id;
}

async function started(): Promise<string> {
  const id = await waiting();
  await startMatch(
    h.db,
    id,
    [
      { seat: 0, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    new Date(),
  );
  return id;
}

const over = async (id: string): Promise<boolean> =>
  endedForGood(await endRowById(h.db, id), SELF, Date.now());

describe('a match that ended for good (З459)', () => {
  it('finished or abandoned after its start: over; in play or unknown: not', async () => {
    const done = await started();
    expect(await over(done)).toBe(false);
    await finishMatch(h.db, done, SELF, 'finished', new Date());
    expect(await over(done)).toBe(true);
    const idle = await started();
    await finishMatch(h.db, idle, SELF, 'abandoned', new Date());
    expect(await over(idle)).toBe(true);
    expect(await over(randomUUID())).toBe(false);
  });

  it('a waiting room closed without a start is not (it keeps «Кімната закрилася»)', async () => {
    const id = await waiting();
    await abandonWaiting(h.db, id, SELF, new Date());
    expect((await endRowById(h.db, id))?.status).toBe('abandoned');
    expect(await over(id)).toBe(false);
  });
});
