/** #127: the journal rows, `last_seq` and the snapshot of one write land together or not at all. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { dealStart, matchSetup } from '../deal.ts';
import { Match, replay } from '../match.ts';
import { seededRng } from '../rng.test-util.ts';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { appendActions, createMatch, loadForRecovery, startMatch } from './matches-repo.ts';
import { migrateDb } from './migrate.ts';

let h: DbHandle;
const T0 = new Date('2026-12-29T12:00:00Z');

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function started(): Promise<{ id: string; m: Match }> {
  const rng = seededRng(21);
  const m = Match.start(dealStart(matchSetup(4), ['a', 'b', 'bot-0', 'bot-1'], rng), rng);
  m.advance();
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 4,
    settings: { seats: 4 },
    ownerMachine: 'm-a',
    leaseUntil: T0,
    engineVersion: ENGINE_VERSION,
    serverBuild: 'dev',
    protocolVersion: PROTOCOL_VERSION,
  });
  await startMatch(h.db, id, [], T0);
  return { id, m };
}

it('a journal row that already exists undoes the whole write', async () => {
  const { id, m } = await started();
  const [e1, e2] = m.journal;
  if (e1 === undefined || e2 === undefined) throw new Error('short journal');
  const both = { seq: 2, state: replay([e1, e2]), room: { v: 1 } };
  expect((await appendActions(h.db, id, 'm-a', 0, [e1, e2], both)).ok).toBe(true);
  // The row's lock is moved back behind the journal: only the journal's primary key is left to refuse.
  await h.db.execute(sql`update matches set last_seq = 1 where id = ${id}`);
  await expect(
    appendActions(h.db, id, 'm-a', 1, [e2], { ...both, room: { v: 1, clockMs: 9 } }),
  ).rejects.toMatchObject({ cause: expect.objectContaining({ code: '23505' }) });
  const rec = await loadForRecovery(h.db, id);
  expect(rec?.match.lastSeq).toBe(1);
  expect(rec?.journal).toEqual([e1, e2]);
  expect(rec?.snapshot?.room).toEqual({ v: 1 });
});

it('a non-integer anywhere in the state or its config writes nothing (D1)', async () => {
  const { id, m } = await started();
  const [e1] = m.journal;
  if (e1 === undefined) throw new Error('short journal');
  const state = replay([e1]);
  for (const bad of [
    { ...state, round: 1.5 },
    { ...state, config: { ...state.config, jailFine: 0.5 } },
  ])
    await expect(
      appendActions(h.db, id, 'm-a', 0, [e1], { seq: 1, state: bad, room: {} }),
    ).rejects.toThrow(/non-integer/);
  expect((await loadForRecovery(h.db, id))?.journal).toEqual([]);
});
