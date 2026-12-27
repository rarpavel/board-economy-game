/**
 * Code audit r3 rules M2 (spec §25 З194) on Postgres: v_build_share_daily counts finished matches with no level built,
 * and the trades, per kind of table (people only, people with bots, solo), from the game's own tables.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-build-share-view';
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

/**
 * A 4-seat match with `people` persons (the rest easy bots), finished at `end` (meta job run) or left in play; every
 * seat's facts then say `levels` levels built and `trades` trades.
 */
async function match(
  people: number,
  end: Date,
  finished: boolean,
  levels: number,
  trades: number,
): Promise<void> {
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
  const seats = [];
  for (let seat = 0; seat < 4; seat++)
    seats.push(
      seat < people
        ? { seat, userId: await account(), tokenHash: null, botLevel: null }
        : { seat, userId: null, tokenHash: null, botLevel: 'easy' },
    );
  await startMatch(h.db, id, seats, new Date(end.getTime() - 45 * 60_000));
  if (!finished) return;
  await appendActions(h.db, id, MACHINE, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', end);
  expect(await runNextMetaJob(h.db)).toBe(id);
  await h.db.execute(sql`update match_results set facts = facts
    || jsonb_build_object('levelsBuilt', ${levels}::int, 'tradesCompleted', ${trades}::int)
    where match_id = ${id}::uuid`);
}

type Counts = Record<string, { finished: number; no_building: number; seat_trades: number }>;
async function byKind(day: string): Promise<Counts> {
  const r = await h.db.execute(
    sql`select kind, finished, no_building, seat_trades from v_build_share_daily where day = ${day}::date`,
  );
  return Object.fromEntries(
    (r.rows as { kind: string; finished: number; no_building: number; seat_trades: number }[]).map(
      (x) => [
        x.kind,
        {
          finished: Number(x.finished),
          no_building: Number(x.no_building),
          seat_trades: Number(x.seat_trades),
        },
      ],
    ),
  );
}

describe('v_build_share_daily (code audit r3 M2)', () => {
  it('finished matches without a level, and trades, per kind of table', async () => {
    // The test database keeps rows of earlier runs: a fresh day for each run.
    const day = new Date(Date.UTC(1900, 0, 1, 12) + randomInt(0, 36_500) * 86_400_000);
    const iso = day.toISOString().slice(0, 10);
    expect(await byKind(iso)).toEqual({});
    await match(4, day, true, 0, 0);
    await match(4, day, true, 2, 1);
    await match(2, day, true, 0, 1);
    await match(1, day, true, 3, 0);
    // Not finished: not counted.
    await match(4, day, false, 0, 0);
    expect(await byKind(iso)).toEqual({
      people_only: { finished: 2, no_building: 1, seat_trades: 4 },
      people_with_bots: { finished: 1, no_building: 1, seat_trades: 4 },
      solo: { finished: 1, no_building: 0, seat_trades: 0 },
    });
  });
});
