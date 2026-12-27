/**
 * Network audit r3 M4: a slot crashed during a rollout that changed the rules version. The new slot leaves the old
 * slot's match alone for FOREIGN_VERSION_GRACE_MS after its lease ran out (the old slot comes back and plays on);
 * later it is abandoned as before. A match this machine held is abandoned at once (it never runs the old version).
 */
import { randomUUID } from 'node:crypto';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { createMatch, loadForRecovery, startMatch } from './db/matches-repo.ts';
import { migrateDb } from './db/migrate.ts';
import { FOREIGN_VERSION_GRACE_MS, restoreMatch } from './recovery.ts';

let h: DbHandle;
const T0 = Date.parse('2026-12-27T10:00:00Z');

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function oldMatch(owner: string, leaseUntil: number): Promise<string> {
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 2,
    settings: { protocolVersion: PROTOCOL_VERSION, seats: 2 },
    ownerMachine: owner,
    leaseUntil: new Date(leaseUntil),
    engineVersion: '0.0.1',
    serverBuild: 'old',
    protocolVersion: PROTOCOL_VERSION,
  });
  await startMatch(h.db, id, [], new Date(leaseUntil - 60_000));
  return id;
}
const status = async (id: string) => (await loadForRecovery(h.db, id))?.match.status;

describe('a match of another rules version', () => {
  it('another machine’s is left to it during the grace, then abandoned', async () => {
    const self = `m-${randomUUID()}`;
    const id = await oldMatch(`m-${randomUUID()}`, T0);
    expect(await restoreMatch(h.db, id, self, () => T0 + 14_000)).toBe('taken');
    expect(await status(id)).toBe('playing');
    expect(await restoreMatch(h.db, id, self, () => T0 + FOREIGN_VERSION_GRACE_MS)).toBe(
      'abandoned',
    );
    expect(await status(id)).toBe('abandoned');
  });

  it('nobody came back: the check at the end of the grace ends it without a request', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const self = `m-${randomUUID()}`;
      const id = await oldMatch(`m-${randomUUID()}`, T0);
      let clock = T0 + 14_000;
      expect(await restoreMatch(h.db, id, self, () => clock)).toBe('taken');
      clock = T0 + FOREIGN_VERSION_GRACE_MS;
      vi.advanceTimersByTime(FOREIGN_VERSION_GRACE_MS - 14_000);
      vi.useRealTimers();
      for (let i = 0; i < 100 && (await status(id)) !== 'abandoned'; i++)
        await new Promise((r) => setTimeout(r, 20));
      expect(await status(id)).toBe('abandoned');
    } finally {
      vi.useRealTimers();
    }
  });

  it('this machine’s own is abandoned at once', async () => {
    const self = `m-${randomUUID()}`;
    const id = await oldMatch(self, T0);
    expect(await restoreMatch(h.db, id, self, () => T0 + 1_000)).toBe('abandoned');
  });
});
