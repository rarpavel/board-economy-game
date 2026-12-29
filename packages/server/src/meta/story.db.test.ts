/** Spec §25 З640 on Postgres: the story reaches a player of the match, and nobody else. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { storyOf } from './story.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-story';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

it('a player of the match gets every seat by number; a stranger and an old match get null', async () => {
  const me = randomUUID();
  await h.db.insert(users).values({
    id: me,
    name: 'p',
    email: `${me}@example.invalid`,
    nick: `p${me.slice(0, 4)}`,
    isAnonymous: false,
  });
  const m = playOut(31);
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
      { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    new Date(),
  );
  await appendActions(h.db, id, MACHINE, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', new Date());
  // Not counted yet.
  expect(await storyOf(h.db, me, id)).toBeNull();
  expect(await runNextMetaJob(h.db)).toBe(id);

  const story = await storyOf(h.db, me, id);
  expect(story?.seats.map((s) => s.seat)).toEqual([0, 1, 2, 3]);
  expect(Object.keys(story?.seats[0] ?? {}).sort()).toEqual([
    'capital',
    'exit',
    'group',
    'outRound',
    'place',
    'rentGot',
    'rentPaid',
    'seat',
  ]);
  expect(story?.seats[0]?.capital).toHaveLength(m.state.round + 1);
  expect(JSON.stringify(story)).not.toContain(me);
  expect(await storyOf(h.db, randomUUID(), id)).toBeNull();

  // Facts written before З640 have no story.
  await h.db
    .update(matchResults)
    .set({ facts: sql`${matchResults.facts} - 'story'` })
    .where(eq(matchResults.matchId, id));
  expect(await storyOf(h.db, me, id)).toBeNull();
});
