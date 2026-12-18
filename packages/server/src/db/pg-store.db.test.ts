/** PgMatchStore (#63) on Postgres: waiting codes of live rooms are not abandoned; a duplicate seq is a conflict. */
import { randomUUID } from 'node:crypto';
import { legalOptions, pendingDecisions } from '@rollisle/bots';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from '../deal.ts';
import { Match, replay } from '../match.ts';
import { roomSnapshot } from '../room-snapshot.ts';
import { seededRng } from '../rng.test-util.ts';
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

const room = roomSnapshot({
  clockMs: 0,
  auctionsSeen: 0,
  trades: [],
  turnCharge: { turnId: -1, ms: 0 },
});
const code = (): string => randomUUID().slice(0, 6).toUpperCase();

describe('PgMatchStore (#63)', () => {
  it('a code freed in memory while its start is not written yet does not abandon that match', async () => {
    const store = new PgMatchStore(h.db, `m-${randomUUID()}`, 'test');
    const c = code();
    const first = randomUUID();
    await store.createWaiting({ id: first, code: c, seats: 2, settings: {} });
    // The first room started in memory (code released) but its start write has not landed yet.
    const second = randomUUID();
    await expect(
      store.createWaiting({ id: second, code: c, seats: 2, settings: {} }),
    ).rejects.toThrow();
    expect((await loadForRecovery(h.db, first))?.match.status).toBe('waiting');
    // Once the first one is written as started, the code is free in the DB too.
    await store.start(first, [], new Date());
    await store.createWaiting({ id: second, code: c, seats: 2, settings: {} });
  });

  it('a waiting row left from before a restart is abandoned when its code comes back', async () => {
    const machine = `m-${randomUUID()}`;
    const c = code();
    const old = randomUUID();
    await new PgMatchStore(h.db, machine, 'test').createWaiting({
      id: old,
      code: c,
      seats: 2,
      settings: {},
    });
    // A new process on the same machine id.
    await new PgMatchStore(h.db, machine, 'test').createWaiting({
      id: randomUUID(),
      code: c,
      seats: 2,
      settings: {},
    });
    expect((await loadForRecovery(h.db, old))?.match.status).toBe('abandoned');
  });

  it('a waiting room closed without a start is abandoned', async () => {
    const store = new PgMatchStore(h.db, `m-${randomUUID()}`, 'test');
    const id = randomUUID();
    await store.createWaiting({ id, code: code(), seats: 2, settings: {} });
    await store.abandon(id, new Date());
    expect((await loadForRecovery(h.db, id))?.match.status).toBe('abandoned');
  });

  it('a journal row that already exists is a conflict, not an error', async () => {
    const store = new PgMatchStore(h.db, `m-${randomUUID()}`, 'test');
    const id = randomUUID();
    await store.createWaiting({ id, code: null, seats: 2, settings: {} });
    await store.start(id, [], new Date());
    const rng = seededRng(4);
    const m = Match.start(dealStart(matchSetup(2), ['human-0', 'bot-0'], rng), rng);
    m.advance();
    const p = pendingDecisions(m.state)[0];
    if (p !== undefined) {
      const intent = legalOptions(m.state, p.seat, p.decision)[0];
      if (intent !== undefined) m.submit(p.seat, randomUUID(), intent);
    }
    const [e1] = m.journal;
    if (e1 === undefined) throw new Error('no journal');
    expect(await store.append(id, 0, [e1], { seq: 1, state: replay([e1]), room })).toEqual({
      ok: true,
    });
    // Same row again with the lock bypassed (last_seq moved back by hand): the primary key refuses it.
    await h.db.execute(`update matches set last_seq = 0 where id = '${id}'`);
    expect(await store.append(id, 0, [e1], { seq: 1, state: replay([e1]), room })).toEqual({
      ok: false,
      reason: 'conflict',
    });
  });
});
