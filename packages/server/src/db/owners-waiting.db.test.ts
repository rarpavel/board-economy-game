/** Network audit r3 M1: the other machines asked about a user's room include those with a live waiting room. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { createMatch, ownersOfUserMatches } from './matches-repo.ts';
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

const room = (ownerMachine: string, leaseUntil: Date) => ({
  id: randomUUID(),
  code: null,
  seats: 4,
  settings: { seats: 4, limitMin: 60 },
  ownerMachine,
  leaseUntil,
  engineVersion: ENGINE_VERSION,
  serverBuild: 'dev',
  protocolVersion: PROTOCOL_VERSION,
});

describe('ownersOfUserMatches and waiting rooms', () => {
  it('names a machine with a live waiting room, not this machine nor an expired one', async () => {
    const self = `m-${randomUUID()}`;
    const peer = `m-${randomUUID()}`;
    const gone = `m-${randomUUID()}`;
    await createMatch(h.db, room(peer, new Date(T0.getTime() + 60_000)));
    await createMatch(h.db, room(self, new Date(T0.getTime() + 60_000)));
    await createMatch(h.db, room(gone, new Date(T0.getTime() - 1)));
    const owners = await ownersOfUserMatches(h.db, randomUUID(), self, T0);
    expect(owners).toContain(peer);
    expect(owners).not.toContain(self);
    expect(owners).not.toContain(gone);
  });
});
