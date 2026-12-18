/** #72 routing rows against a real Postgres (`test:db`): who owns a match by id and a waiting room by code. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import {
  createMatch,
  finishMatch,
  loadForRecovery,
  routeByCode,
  routeById,
  startMatch,
  type NewMatch,
} from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';

let h: DbHandle;
const T0 = new Date('2026-12-17T12:00:00Z');

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

function row(over: Partial<NewMatch> = {}): NewMatch {
  return {
    id: randomUUID(),
    code: null,
    seats: 2,
    settings: { seats: 2, limitMin: 60 },
    ownerMachine: 'm-old',
    leaseUntil: new Date(T0.getTime() + 10_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'dev',
    protocolVersion: PROTOCOL_VERSION,
    ...over,
  };
}

/** A code no other test row holds (codes are unique among waiting rooms). */
const freshCode = (): string =>
  randomUUID()
    .replace(/[^A-Z0-9]/gi, '')
    .slice(0, 6)
    .toUpperCase();

describe('routing rows', () => {
  it('routeById returns owner, lease and status; null for an unknown id', async () => {
    const m = row();
    await createMatch(h.db, m);
    expect(await routeById(h.db, m.id)).toEqual({
      ownerMachine: 'm-old',
      leaseUntil: m.leaseUntil.getTime(),
      status: 'waiting',
    });
    expect(await routeById(h.db, randomUUID())).toBeNull();
  });

  it('routeByCode finds only a waiting room', async () => {
    const code = freshCode();
    const m = row({ code });
    await createMatch(h.db, m);
    expect((await routeByCode(h.db, code))?.ownerMachine).toBe('m-old');
    await finishMatch(h.db, m.id, 'm-old', 'abandoned', T0);
    expect(await routeByCode(h.db, code)).toBeNull();
  });

  it('a started match keeps its start time for the drain deadline', async () => {
    const m = row();
    await createMatch(h.db, m);
    await startMatch(
      h.db,
      m.id,
      [
        { seat: 0, userId: null, tokenHash: null, botLevel: 'easy' },
        { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
      ],
      T0,
    );
    const rec = await loadForRecovery(h.db, m.id);
    expect(rec?.match.startedAt?.getTime()).toBe(T0.getTime());
    expect((await routeById(h.db, m.id))?.status).toBe('playing');
  });
});
