/**
 * #127, #63: a journal write whose answer is lost (the client gives up after `query_timeout`, the statement runs on)
 * is written again by the match's writer. That retry must not read this process's own rows as another owner's.
 */
import { randomUUID } from 'node:crypto';
import { legalOptions, pendingDecisions } from '@rollisle/bots';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { dealStart, matchSetup } from '../deal.ts';
import { Match, replay, type JournalEntry } from '../match.ts';
import { roomSnapshot } from '../room-snapshot.ts';
import { seededRng } from '../rng.test-util.ts';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { loadForRecovery } from './matches-repo.ts';
import { migrateDb } from './migrate.ts';
import { PgMatchStore } from './pg-store.ts';
import * as schema from './schema.ts';

let h: DbHandle;
let impatient: pg.Pool;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  impatient = new pg.Pool({ connectionString: databaseUrl(), query_timeout: 300 });
});
afterAll(async () => {
  await impatient.end();
  await h.close();
});

const room = roomSnapshot({
  clockMs: 0,
  auctionsSeen: 0,
  trades: [],
  turnCharge: { turnId: -1, ms: 0 },
});

/** A started match with one entry stored, and a second write that timed out here but landed in the database. */
async function lostAnswer(): Promise<{
  store: PgMatchStore;
  id: string;
  journal: readonly JournalEntry[];
  snap: (seq: number) => Parameters<PgMatchStore['append']>[3];
}> {
  const store = new PgMatchStore(drizzle({ client: impatient, schema }), 'm-a', 'test');
  const id = randomUUID();
  await store.createWaiting({ id, code: null, seats: 4, settings: {} });
  await store.start(id, [], new Date());
  const rng = seededRng(31);
  const m = Match.start(dealStart(matchSetup(4), ['a', 'bot-0', 'bot-1', 'bot-2'], rng), rng);
  m.advance();
  while (m.journal.length < 3) {
    const p = pendingDecisions(m.state)[0];
    const intent = p === undefined ? undefined : legalOptions(m.state, p.seat, p.decision)[0];
    if (p === undefined || intent === undefined) throw new Error('nothing to play');
    m.submit(p.seat, randomUUID(), intent);
    m.advance();
  }
  const journal = m.journal;
  const snap = (seq: number) => ({ seq, state: replay(journal.slice(0, seq)), room });
  expect((await store.append(id, 0, journal.slice(0, 1), snap(1))).ok).toBe(true);

  const holder = new pg.Client({ connectionString: databaseUrl() });
  await holder.connect();
  await holder.query('begin');
  await holder.query('select 1 from matches where id = $1 for update', [id]);
  await expect(store.append(id, 1, journal.slice(1, 2), snap(2))).rejects.toThrow();
  await holder.query('commit');
  await holder.end();
  // The statement the store gave up on goes on once the row is free.
  await expect
    .poll(async () => (await loadForRecovery(h.db, id))?.match.lastSeq, { timeout: 10_000 })
    .toBe(2);
  return { store, id, journal, snap };
}

it('the same batch again is written, not a conflict', async () => {
  const { store, id, journal, snap } = await lostAnswer();
  expect(await store.append(id, 1, journal.slice(1, 2), snap(2))).toEqual({ ok: true });
  expect((await loadForRecovery(h.db, id))?.journal).toEqual(journal.slice(0, 2));
});

it('a larger batch writes only what is missing', async () => {
  const { store, id, journal, snap } = await lostAnswer();
  expect(await store.append(id, 1, journal.slice(1, 3), snap(3))).toEqual({ ok: true });
  const rec = await loadForRecovery(h.db, id);
  expect(rec?.journal).toEqual(journal.slice(0, 3));
  expect(rec?.snapshot?.seq).toBe(3);
});

it('rows of someone else, or another owner, are still a conflict', async () => {
  const a = await lostAnswer();
  const [, e2] = a.journal;
  if (e2 === undefined) throw new Error('short journal');
  const other = { ...e2, clientActionId: randomUUID() };
  expect((await a.store.append(a.id, 1, [other], a.snap(2))).ok).toBe(false);
  const b = await lostAnswer();
  await h.db.execute(`update matches set owner_machine = 'm-b' where id = '${b.id}'`);
  expect((await b.store.append(b.id, 1, b.journal.slice(1, 2), b.snap(2))).ok).toBe(false);
});
