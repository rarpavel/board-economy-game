/** #113 part 2 on Postgres: host, rematch and used invites of a match reach S02, S03 and S06. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { invites, userAchievements, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-room-ctx';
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
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: false,
  });
  return id;
}

const count = async (userId: string, achId: string) =>
  (
    await h.db
      .select({ count: userAchievements.count })
      .from(userAchievements)
      .where(and(eq(userAchievements.userId, userId), eq(userAchievements.achId, achId)))
  )[0]?.count ?? 0;

/** A finished 4-seat match of `u0`, `u1` and 2 bots with the room's start settings. */
async function finished(u0: string, u1: string, settings: object): Promise<string> {
  const m = playOut(31);
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 4,
    settings: { seats: 4, limitMin: 40, ...settings },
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
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  return id;
}

async function invite(
  matchId: string,
  by: string,
  kind: 'link' | 'call_friend',
  to: { seat?: number; user?: string },
  used: boolean,
): Promise<void> {
  await h.db.insert(invites).values({
    id: randomUUID(),
    kind,
    roomId: matchId,
    matchId: kind === 'call_friend' ? matchId : null,
    seat: to.seat ?? null,
    toUser: to.user ?? null,
    createdBy: by,
    expiresAt: new Date(Date.now() + 60_000),
    usedAt: used ? new Date() : null,
  });
}

describe('room context of the meta job', () => {
  it('a rematch counts S02 for both, the host S06, the inviter of a friend who finished S03', async () => {
    const a = await user();
    const b = await user();
    const id = await finished(a, b, { hostSeat: 0, rematch: true });
    await invite(id, a, 'call_friend', { seat: 1 }, true);
    await finishMatch(h.db, id, MACHINE, 'finished', new Date());
    expect(await runNextMetaJob(h.db)).toBe(id);
    expect([await count(a, 'S02'), await count(b, 'S02')]).toEqual([1, 1]);
    expect([await count(a, 'S06'), await count(b, 'S06')]).toEqual([1, 0]);
    expect([await count(a, 'S03'), await count(b, 'S03')]).toEqual([1, 0]);
  });

  it('a friend invite into the waiting room counts; an unused invite or a plain room does not', async () => {
    const a = await user();
    const b = await user();
    const id = await finished(a, b, {});
    await invite(id, b, 'link', { user: a }, true);
    await invite(id, a, 'link', { user: b }, false);
    await finishMatch(h.db, id, MACHINE, 'finished', new Date());
    expect(await runNextMetaJob(h.db)).toBe(id);
    expect([await count(a, 'S03'), await count(b, 'S03')]).toEqual([0, 1]);
    expect([await count(a, 'S02'), await count(a, 'S06')]).toEqual([0, 0]);
  });
});
