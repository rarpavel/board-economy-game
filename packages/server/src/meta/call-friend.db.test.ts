/** #99 part 2 on Postgres: the meta step reads «Покликати друга» from `matches.call_friend` and `joined_seq` (M4). */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import {
  appendActions,
  createMatch,
  finishMatch,
  startMatch,
  takeBotSeat,
} from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, userProgress, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { extractFacts } from './facts.ts';
import { runNextMetaJob } from './worker.ts';
import { matchXp, type HumanContext } from './xp.ts';

const MACHINE = 'm-call-friend';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: 'p',
    isAnonymous: false,
    finishedMatches: 3,
  });
  return id;
}

const human = (seat: number, joinedBotSeat: boolean): HumanContext => ({
  seat: seat as HumanContext['seat'],
  turnsSubstituted: 0,
  finishedBefore: 3,
  friendInMatch: false,
  joinedBotSeat,
  botsOnlyOrdinalToday: null,
  linked: true,
  deviceHash: null,
});

describe('meta step of a «Покликати друга» match (#99, M4)', () => {
  it('callFriend and the friend’s joined seat reach matchXp', async () => {
    const host = await user();
    const friend = await user();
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
        { seat: 0, userId: host, tokenHash: null, botLevel: null },
        { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
        { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
        { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
      ],
      new Date(),
    );
    const joinedSeq = Math.min(40, m.state.seq);
    expect(
      await takeBotSeat(h.db, id, MACHINE, { seat: 1, userId: friend, tokenHash: 'h', joinedSeq }),
    ).toBe(true);
    const clockMs = 45 * 60_000;
    expect(
      (
        await appendActions(h.db, id, MACHINE, 0, m.journal, {
          seq: m.state.seq,
          state: m.state,
          room: { v: 1, clockMs },
        })
      ).ok,
    ).toBe(true);
    expect(await finishMatch(h.db, id, MACHINE, 'finished', new Date())).toBe(true);
    expect(await runNextMetaJob(h.db, new Date())).toBe(id);

    const expected = matchXp(
      extractFacts(m.journal, { left: [], joined: [{ seat: 1, seq: joinedSeq }] }),
      { clockMs, limitMin: 40, firstGame: false, trainingTempo: false, callFriend: true },
      [human(0, false), human(1, true)],
    );
    const rows = await h.db.select().from(matchResults).where(eq(matchResults.matchId, id));
    for (const e of expected) {
      const row = rows.find((r) => r.seat === e.seat);
      expect(row).toMatchObject({ xp: e.xp, countedWin: false, leagueEligible: false });
    }
    const [p] = await h.db.select().from(userProgress).where(eq(userProgress.userId, friend));
    expect(p?.xpTotal ?? 0).toBe(expected.find((e) => e.seat === 1)?.xp ?? -1);
  });
});
