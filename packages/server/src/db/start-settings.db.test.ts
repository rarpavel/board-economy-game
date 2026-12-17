/** #63 after #68: the start write stores the effective room settings, which the restore (#64) rebuilds from. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { loadForRecovery } from './matches-repo.ts';
import { migrateDb } from './migrate.ts';
import { PgMatchStore } from './pg-store.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

it('start replaces the create-time settings with the effective ones; without them they stay', async () => {
  const store = new PgMatchStore(h.db, `m-${randomUUID()}`, 'test');
  const changed = randomUUID();
  await store.createWaiting({ id: changed, code: null, seats: 3, settings: { seats: 3 } });
  const effective = {
    protocolVersion: 5,
    seats: 3,
    limitMin: 50,
    calmPace: true,
    learningPace: true,
  };
  await store.start(changed, [], new Date(), effective);
  expect((await loadForRecovery(h.db, changed))?.match.settings).toEqual(effective);

  const kept = randomUUID();
  await store.createWaiting({ id: kept, code: null, seats: 2, settings: { seats: 2 } });
  await store.start(kept, [], new Date());
  expect((await loadForRecovery(h.db, kept))?.match.settings).toEqual({ seats: 2 });
});
