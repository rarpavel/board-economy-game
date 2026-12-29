/** #113 on Postgres: progress, unlock with its reward once, the gate, a rerun, S05, merge and delete. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import {
  entitlements,
  metaJobs,
  userAchievementSets,
  userAchievements,
  users,
} from '../db/schema.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { codeOf, decide, incomingOf, sendRequest } from '../friends/friends.ts';
import { playOut } from '../play-out.test-util.ts';
import { achievementsOf, applyAchievementSteps } from './achievements-store.ts';
import type { AchievementStep } from './achievements.ts';
import { runNextMetaJob } from './worker.ts';

const T0 = new Date('2027-03-01T12:00:00Z');
const MACHINE = 'm-ach';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function user(anonymous = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: anonymous,
  });
  return id;
}

const count: (id: string, n?: number) => AchievementStep = (id, n = 1) => ({
  id,
  kind: 'count',
  target: id === 'G05' ? 25 : 1,
  add: n,
  keys: [],
});
const ach = async (userId: string, achId: string) =>
  (
    await h.db
      .select()
      .from(userAchievements)
      .where(and(eq(userAchievements.userId, userId), eq(userAchievements.achId, achId)))
  )[0];
const rewards = async (userId: string) =>
  (
    await h.db
      .select({ itemId: entitlements.itemId, source: entitlements.source })
      .from(entitlements)
      .where(eq(entitlements.userId, userId))
  ).filter((r) => r.source === 'achievement');

describe('store', () => {
  it('a count unlocks at its target and grants the reward once', async () => {
    const a = await user();
    expect(await applyAchievementSteps(h.db, a, [count('G05', 20)], T0)).toEqual([]);
    expect(await applyAchievementSteps(h.db, a, [count('G05', 7)], T0)).toEqual(['G05']);
    expect(await applyAchievementSteps(h.db, a, [count('G05', 1)], T0)).toEqual([]);
    expect((await ach(a, 'G05'))?.count).toBe(28);
    expect((await ach(a, 'G05'))?.unlockedAt?.getTime()).toBe(T0.getTime());
    expect(await rewards(a)).toEqual([{ itemId: 'frame.saleroom', source: 'achievement' }]);
  });

  it('a set counts distinct keys; per-key counts the best key', async () => {
    const a = await user();
    const roles = (r: string): AchievementStep => ({
      id: 'G14',
      kind: 'set',
      target: 6,
      add: 0,
      keys: [r],
    });
    for (const r of ['builder', 'builder', 'logist'])
      await applyAchievementSteps(h.db, a, [roles(r)], T0);
    expect((await ach(a, 'G14'))?.count).toBe(2);
    const crew = (k: string[]): AchievementStep => ({
      id: 'S08',
      kind: 'perKey',
      target: 10,
      add: 0,
      keys: k,
    });
    for (let i = 0; i < 9; i++) await applyAchievementSteps(h.db, a, [crew(['f', 'g'])], T0);
    await applyAchievementSteps(h.db, a, [crew(['g'])], T0);
    expect((await ach(a, 'S08'))?.count).toBe(10);
    expect((await ach(a, 'S08'))?.unlockedAt).not.toBeNull();
  });

  it('GET-able view: all 37 (30 and the 7 for boards, З910), progress capped at the target, unlock date', async () => {
    const a = await user();
    await applyAchievementSteps(h.db, a, [count('G01')], T0);
    const view = await achievementsOf(h.db, a);
    expect(view).toHaveLength(37);
    expect(view.find((v) => v.id === 'G01')).toEqual({
      id: 'G01',
      count: 1,
      target: 1,
      unlockedAt: T0.toISOString(),
    });
    expect(view.find((v) => v.id === 'G15')).toMatchObject({ count: 0, unlockedAt: null });
  });
});

describe('S05 «Коло друзів»', () => {
  it('unlocks on the 5th accepted friend without a match', async () => {
    const me = await user();
    for (let i = 0; i < 5; i++) {
      const f = await user();
      await sendRequest(h.db, f, { source: 'code', code: (await codeOf(h.db, me)).code }, T0);
      const [req] = (await incomingOf(h.db, me, T0)).filter((r) => r.fromUserId === f);
      await decide(h.db, me, req?.id ?? '', true, T0);
      expect((await ach(me, 'S05'))?.unlockedAt ?? null).toEqual(i === 4 ? T0 : null);
    }
    expect(await rewards(me)).toEqual([{ itemId: 'title.inner-circle', source: 'achievement' }]);
  });
});

/** A finished 4-seat match (2 humans), as the room writes it. */
async function finishedMatch(
  u0: string,
  u1: string,
  clockMs: number,
  timeoutSeat?: number,
): Promise<string> {
  const m = playOut(31, 4, 400, timeoutSeat);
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
    room: { v: 1, clockMs },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', new Date());
  return id;
}

describe('meta job', () => {
  it('counted seats progress once; a rerun adds nothing; a short match (not counted) adds nothing', async () => {
    const a = await user();
    const b = await user();
    const id = await finishedMatch(a, b, 45 * 60_000);
    expect(await runNextMetaJob(h.db)).toBe(id);
    expect((await ach(a, 'G01'))?.count).toBe(1);
    expect((await ach(a, 'G15'))?.count).toBe(1);
    // Rerun: the job is set back to pending; results exist, so nothing is added.
    await h.db.update(metaJobs).set({ status: 'pending' }).where(eq(metaJobs.matchId, id));
    expect(await runNextMetaJob(h.db)).toBe(id);
    expect((await ach(a, 'G15'))?.count).toBe(1);

    const c = await user();
    const d = await user();
    const short = await finishedMatch(c, d, 60_000);
    expect(await runNextMetaJob(h.db)).toBe(short);
    expect(await ach(c, 'G01')).toBeUndefined();
  });
});

async function befriend(a: string, b: string): Promise<void> {
  await sendRequest(h.db, b, { source: 'code', code: (await codeOf(h.db, a)).code }, T0);
  const [req] = (await incomingOf(h.db, a, T0)).filter((r) => r.fromUserId === b);
  await decide(h.db, a, req?.id ?? '', true, T0);
}

describe('«люди» gate (D243)', () => {
  it('two friends who both played count S01; a friend under 50% own turns does not', async () => {
    const a = await user();
    const b = await user();
    await befriend(a, b);
    const both = await finishedMatch(a, b, 45 * 60_000);
    expect(await runNextMetaJob(h.db)).toBe(both);
    expect((await ach(a, 'S01'))?.unlockedAt).toBeTruthy();
    expect((await ach(b, 'S01'))?.unlockedAt).toBeTruthy();

    const c = await user();
    const d = await user();
    await befriend(c, d);
    // Seat 0 (c) lets the room time out every turn: under 50% own turns, so d played with no people.
    const idle = await finishedMatch(c, d, 45 * 60_000, 0);
    expect(await runNextMetaJob(h.db)).toBe(idle);
    expect(await ach(d, 'S01')).toBeUndefined();
    expect((await ach(d, 'G01'))?.count).toBe(1);
  });
});

describe('merge and delete (decision 6)', () => {
  it('counters take the max, unlocks the earliest date, sets the union; the union can unlock', async () => {
    const account = await user();
    const guest = await user(true);
    const T1 = new Date(T0.getTime() + 60_000);
    await applyAchievementSteps(h.db, account, [count('G05', 10), count('G01')], T1);
    await applyAchievementSteps(h.db, guest, [count('G05', 20), count('G01')], T0);
    const set = (keys: string[]): AchievementStep => ({
      id: 'C07',
      kind: 'set',
      target: 6,
      add: 0,
      keys,
    });
    await applyAchievementSteps(h.db, account, [set(['A', 'B', 'C'])], T0);
    await applyAchievementSteps(h.db, guest, [set(['C', 'D', 'E', 'F'])], T0);
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect((await ach(account, 'G05'))?.count).toBe(20);
    expect((await ach(account, 'G01'))?.unlockedAt?.getTime()).toBe(T0.getTime());
    expect((await ach(account, 'C07'))?.count).toBe(6);
    expect((await ach(account, 'C07'))?.unlockedAt).not.toBeNull();
    expect((await rewards(account)).map((r) => r.itemId)).toContain('frame.island-map');
  });

  it('delete removes the rows and other players’ per-friend counts naming the person', async () => {
    const a = await user();
    const b = await user();
    await applyAchievementSteps(h.db, a, [count('G01')], T0);
    await applyAchievementSteps(
      h.db,
      b,
      [{ id: 'S08', kind: 'perKey', target: 10, add: 0, keys: [a] }],
      T0,
    );
    await h.db.transaction((tx) => deleteUsersIn(tx, [a]));
    expect(await ach(a, 'G01')).toBeUndefined();
    expect(
      await h.db.select().from(userAchievementSets).where(eq(userAchievementSets.key, a)),
    ).toEqual([]);
  });
});
