/** Spec §25 З790 on Postgres: the replay is given to the match's own players only, and only when it is exact. */
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { journal, matches, matchSeats, snapshots, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { handleMatchReplay, matchReplayOf, REPLAY_LIMIT } from './match-replay.ts';
import { pastMatchOf } from './past-match.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-replay';
const DAY = 86_400_000;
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
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'Оля', isAnonymous: false });
  return id;
}

/** A finished, counted match of `me` (seat 0) and `other` (seat 1) with two bots. */
async function played(me: string, other: string): Promise<string> {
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
    aliasScope: null,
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
  await appendActions(h.db, id, MACHINE, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', new Date());
  expect(await runNextMetaJob(h.db)).toBe(id);
  return id;
}

const flag = async (me: string, id: string, now = new Date()): Promise<string | undefined> =>
  (await pastMatchOf(h.db, me, id, now))?.replay;

describe('a past match by turns (З790)', () => {
  it('each player gets their own seat’s view through the database; nobody else gets anything', async () => {
    const [me, other] = [await account(), await account()];
    const id = await played(me, other);
    expect(await flag(me, id)).toBe('ready');
    const mine = await matchReplayOf(h.db, me, id, new Date());
    const theirs = await matchReplayOf(h.db, other, id, new Date());
    if (mine === null || theirs === null || typeof mine === 'string' || typeof theirs === 'string')
      throw new Error('no replay');
    expect([mine.seat, theirs.seat]).toEqual([0, 1]);
    expect(mine.frames.at(-1)?.state.status).toBe('finished');
    expect(Object.keys(mine.frames[0]?.state.rolePick?.offers ?? {})).toEqual(['0']);
    expect(Object.keys(theirs.frames[0]?.state.rolePick?.offers ?? {})).toEqual(['1']);
    for (const secret of [me, other]) expect(JSON.stringify(mine)).not.toContain(secret);
    expect(await matchReplayOf(h.db, await account(), id, new Date())).toBeNull();
    expect(await matchReplayOf(h.db, me, randomUUID(), new Date())).toBeNull();
  });

  it('a seat taken over mid-match gives a spectator’s view of the part before', async () => {
    const [me, other] = [await account(), await account()];
    const id = await played(me, other);
    await h.db
      .update(matchSeats)
      .set({ joinedSeq: 40 })
      .where(and(eq(matchSeats.matchId, id), eq(matchSeats.seat, 0)));
    const mine = await matchReplayOf(h.db, me, id, new Date());
    if (mine === null || typeof mine === 'string') throw new Error('no replay');
    expect(mine.frames[0]?.state.rolePick).toEqual({ offers: {}, picks: {} });
  });

  it('says why there is none: past 30 days, cleaned up, other rules, another match', async () => {
    const [me, other] = [await account(), await account()];
    const id = await played(me, other);
    const now = new Date();
    const later = new Date(now.getTime() + 31 * DAY);
    expect(await matchReplayOf(h.db, me, id, later)).toBe('gone');
    expect(await flag(me, id, later)).toBe('gone');

    await h.db.update(matches).set({ engineVersion: '1.0.0' }).where(eq(matches.id, id));
    expect(await matchReplayOf(h.db, me, id, now)).toBe('rules');
    expect(await flag(me, id)).toBe('rules');
    await h.db.update(matches).set({ engineVersion: ENGINE_VERSION }).where(eq(matches.id, id));

    // The same version, but the rebuilt end is not the stored one.
    await h.db.execute(
      sql`update snapshots set state = jsonb_set(state, '{round}', '1') where match_id = ${id}`,
    );
    expect(await matchReplayOf(h.db, me, id, now)).toBe('rules');

    await h.db.delete(journal).where(and(eq(journal.matchId, id), eq(journal.seq, 7)));
    expect(await matchReplayOf(h.db, me, id, now)).toBe('gone');
    await h.db.delete(snapshots).where(eq(snapshots.matchId, id));
    expect(await matchReplayOf(h.db, me, id, now)).toBe('gone');
    expect(await flag(me, id)).toBe('gone');
  });

  it('over HTTP: its player only, the same 404 for the rest, and a limit per player', async () => {
    const [me, other] = [await account(), await account()];
    const id = await played(me, other);
    const limits = new MemoryRateLimitStore();
    const get = async (user: string | null, matchId: string, method = 'GET') => {
      const req = Object.assign(Readable.from([]), {
        method,
        url: `/api/profile/matches/${matchId}/replay`,
        headers: { authorization: 'Bearer x' },
      });
      const answer = { status: 0, body: '' };
      const res = {
        headersSent: false,
        writeHead(s: number) {
          answer.status = s;
          return this;
        },
        end(chunk?: string) {
          answer.body = chunk ?? '';
        },
      };
      const auth = {
        api: {
          getSession: () => Promise.resolve(user === null ? null : { user: { id: user } }),
        },
      } as unknown as GameAuth;
      await handleMatchReplay(
        auth,
        h.db,
        limits,
        req as unknown as IncomingMessage,
        res as unknown as ServerResponse,
      );
      return answer;
    };
    const mine = await get(me, id);
    expect(mine.status).toBe(200);
    expect(Object.keys(JSON.parse(mine.body) as object)).toEqual(['replay']);
    expect((await get(null, id)).status).toBe(401);
    expect((await get(me, id, 'POST')).status).toBe(405);
    const stranger = await get(await account(), id);
    expect(stranger.status).toBe(404);
    expect(await get(me, randomUUID())).toEqual(stranger);
    expect(await get(me, 'not-an-id')).toEqual(stranger);
    await h.db.update(matches).set({ engineVersion: '1.0.0' }).where(eq(matches.id, id));
    expect(JSON.parse((await get(me, id)).body)).toEqual({ unavailable: 'rules' });
    for (let i = 0; i < REPLAY_LIMIT.max; i++) await get(me, 'not-an-id');
    expect((await get(me, id)).status).toBe(429);
    expect((await get(other, id)).status).toBe(200);
  });
});
