/**
 * Network audit r5 M1 review (spec §25 З347): an exiting machine ends the routing of its finished matches to it, so
 * the next machine answers for their results rooms at once. Real Postgres (`test:db`, DATABASE_URL), as
 * matches-repo.db.test.ts.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { createMatch, finishMatch, releaseFinished, startMatch } from './matches-repo.ts';
import { migrateDb } from './migrate.ts';
import { matches } from './schema.ts';

let h: DbHandle;
const T0 = new Date('2026-12-27T06:00:00Z');

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function row(owner: string, finished: boolean): Promise<string> {
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 2,
    settings: { seats: 2, limitMin: 60 },
    ownerMachine: owner,
    leaseUntil: new Date(T0.getTime() + 10_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'dev',
    protocolVersion: PROTOCOL_VERSION,
  });
  await startMatch(h.db, id, [], T0);
  if (finished) expect(await finishMatch(h.db, id, owner, 'finished', T0)).toBe(true);
  return id;
}

async function leaseOf(id: string): Promise<number> {
  const [r] = await h.db.select({ at: matches.leaseUntil }).from(matches).where(eq(matches.id, id));
  return r?.at.getTime() ?? -1;
}

describe('releaseFinished (network audit r5 M1 review)', () => {
  it("moves only this machine's finished leases back to the routing bound", async () => {
    const owner = `m-${randomUUID().slice(0, 8)}`;
    const mine = await row(owner, true);
    const playing = await row(owner, false);
    const other = await row(`m-${randomUUID().slice(0, 8)}`, true);
    const bound = new Date(T0.getTime() - 135_000);
    expect(await releaseFinished(h.db, owner, bound)).toBe(1);
    expect(await leaseOf(mine)).toBe(bound.getTime());
    expect(await leaseOf(playing)).toBe(T0.getTime() + 10_000);
    expect(await leaseOf(other)).toBe(T0.getTime() + 10_000);
    // Already past the bound: nothing to do.
    expect(await releaseFinished(h.db, owner, bound)).toBe(0);
  });
});
