/** Network audit r3 M2: a code whose match plays on another live machine. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { codeStartedElsewhere, createMatch, startMatch } from './matches-repo.ts';
import { migrateDb } from './migrate.ts';

let h: DbHandle;
const T0 = new Date('2026-12-26T12:00:00Z');

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function room(code: string, owner: string, lease: Date, start: boolean): Promise<void> {
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code,
    seats: 2,
    settings: { seats: 2, limitMin: 60 },
    ownerMachine: owner,
    leaseUntil: lease,
    engineVersion: ENGINE_VERSION,
    serverBuild: 'dev',
    protocolVersion: PROTOCOL_VERSION,
  });
  if (start)
    await startMatch(h.db, id, [{ seat: 0, userId: null, tokenHash: null, botLevel: null }], T0);
}

describe('codeStartedElsewhere', () => {
  it('only a match in play, on another machine, with a live lease', async () => {
    const self = `m-${randomUUID()}`;
    const peer = `m-${randomUUID()}`;
    const live = new Date(T0.getTime() + 60_000);
    const code = (n: number): string => `C${n}${randomUUID().slice(0, 4).toUpperCase()}`;
    const [played, waiting, mine, expired] = [code(1), code(2), code(3), code(4)];
    await room(played, peer, live, true);
    await room(waiting, peer, live, false);
    await room(mine, self, live, true);
    await room(expired, peer, new Date(T0.getTime() - 1), true);
    expect(await codeStartedElsewhere(h.db, played, self, T0)).toBe(true);
    expect(await codeStartedElsewhere(h.db, waiting, self, T0)).toBe(false);
    expect(await codeStartedElsewhere(h.db, mine, self, T0)).toBe(false);
    expect(await codeStartedElsewhere(h.db, expired, self, T0)).toBe(false);
  });
});
