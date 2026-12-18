/** #100 on Postgres: the meta worker reports game_end once per human seat, with props valid for texts-v1 §10. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { EVENT_PROPS, PROTOCOL_VERSION, type EventName } from '@rollisle/protocol';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, users } from '../db/schema.ts';
import { extractFacts } from '../meta/facts.ts';
import { runNextMetaJob } from '../meta/worker.ts';
import { playOut } from '../play-out.test-util.ts';
import type { Analytics } from './analytics.ts';
import { metaEventHooks } from './meta-events.ts';

const MACHINE = 'm-analytics';
let h: DbHandle;
let tracked: { userId: string; name: EventName; props: unknown }[] = [];
const recorder: Analytics = {
  track: (userId, name, props) => {
    tracked.push({ userId, name, props });
    return Promise.resolve();
  },
  pid: () => '',
};

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  // Jobs other DB test files left behind must not be picked up here.
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function user(finished: number): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: 'p',
    finishedMatches: finished,
  });
  return id;
}

describe('game_end from the meta worker (#100)', () => {
  it('one valid game_end per human seat, nothing for bots, nothing again on a rerun', async () => {
    const u0 = await user(0);
    const u1 = await user(5);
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
        { seat: 0, userId: u0, tokenHash: null, botLevel: null },
        { seat: 1, userId: u1, tokenHash: null, botLevel: null },
        { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
        { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
      ],
      new Date(),
    );
    await appendActions(h.db, id, MACHINE, 0, m.journal, {
      seq: m.state.seq,
      state: m.state,
      room: { v: 1, clockMs: 45 * 60_000, realMs: 52 * 60_000 + 59_000, emergencySeen: true },
    });
    expect(await finishMatch(h.db, id, MACHINE, 'finished', new Date())).toBe(true);

    tracked = [];
    const hooks = metaEventHooks(recorder);
    expect(await runNextMetaJob(h.db, new Date(), hooks.onLevelUp, hooks.onSeatEnd)).toBe(id);
    const ends = tracked.filter((t) => t.name === 'game_end');
    expect(ends.map((e) => e.userId).sort()).toEqual([u0, u1].sort());
    const facts = extractFacts(m.journal, { left: [] });
    const results = await h.db.select().from(matchResults).where(eq(matchResults.matchId, id));
    for (const e of ends) {
      const props = EVENT_PROPS.game_end.parse(e.props);
      const r = results.find((x) => x.userId === e.userId);
      expect(props).toMatchObject({
        match_id: id,
        place: r?.place,
        players: 4,
        reason: { time: 'clock', lastStanding: 'last_standing', noHumans: 'no_humans' }[
          facts.reason
        ],
        emergency_time: true,
        real_min: 52,
        clock_min: 45,
        rounds: facts.rounds,
        xp: r?.xp,
        own_moves_share: (r?.xpBreakdown as { ownShareBp?: number } | undefined)?.ownShareBp,
        league_counted: false,
        is_first_match: e.userId === u0,
        is_newbie: e.userId === u0,
      });
    }

    // A rerun of the same job writes no new result rows, so it reports nothing.
    await h.db.execute(sql`update meta_jobs set status = 'pending' where match_id = ${id}`);
    tracked = [];
    expect(await runNextMetaJob(h.db, new Date(), hooks.onLevelUp, hooks.onSeatEnd)).toBe(id);
    expect(tracked).toEqual([]);
  });
});
