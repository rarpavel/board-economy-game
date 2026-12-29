/** Spec §25 З751 on Postgres: a past match tells its players the waiting-room slots, the colours of the match. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, matchSeats, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { pastMatchOf } from './past-match.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-past-colours';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function account(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: false,
  });
  return id;
}

it('the slots of the people, a called friend included; none in a match counted before', async () => {
  const [me, other, friend] = [await account(), await account(), await account()];
  const m = playOut(31);
  // The draw put the third person of the room first and the host second.
  const seatOrder = ['human-2', 'human-0', 'bot-0', 'bot-1'];
  const journal = m.journal.map((e) =>
    e.action.type === 'SYS_START' ? { ...e, action: { ...e.action, seatOrder } } : e,
  );
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 4,
    settings: { seats: 4, limitMin: 40 },
    ownerMachine: MACHINE,
    leaseUntil: new Date(Date.now() + 60_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
  });
  await startMatch(
    h.db,
    id,
    [
      { seat: 0, userId: me, tokenHash: null, botLevel: null },
      { seat: 1, userId: other, tokenHash: null, botLevel: null },
      { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    new Date(),
  );
  await appendActions(h.db, id, MACHINE, 0, journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  await h.db
    .update(matchSeats)
    .set({ userId: friend, botLevel: null, joinedSeq: 5 })
    .where(sql`${matchSeats.matchId} = ${id} and ${matchSeats.seat} = 3`);
  await finishMatch(h.db, id, MACHINE, 'finished', new Date());
  expect(await runNextMetaJob(h.db)).toBe(id);

  const slots = (await pastMatchOf(h.db, me, id))?.slots;
  expect([...(slots ?? [])].sort((a, b) => a.seat - b.seat)).toEqual([
    { seat: 0, slot: 2 },
    { seat: 1, slot: 0 },
    { seat: 3, slot: 1 },
  ]);

  await h.db
    .update(matchResults)
    .set({ facts: sql`${matchResults.facts} - 'slot'` })
    .where(eq(matchResults.matchId, id));
  expect((await pastMatchOf(h.db, me, id))?.slots).toEqual([]);
});
