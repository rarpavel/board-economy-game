/** #114 on Postgres: the week by time zone, 60 XP once, replacement, HTTP, merge and delete. */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import {
  matchResults,
  matches,
  metaJobs,
  userProgress,
  userWeeklyGoals,
  users,
} from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { catalogueOf, SHOP_ITEMS } from '../shop/catalogue.ts';
import { handleShop } from '../shop/http.ts';
import type { SeatFacts } from './facts.ts';
import { GOAL_XP, type GoalInput } from './goals.ts';
import { applyGoals, ensureWeek, goalsOf, replaceGoal } from './goals-store.ts';
import { levelOf, xpForLevel } from './levels.ts';
import { weekKey } from './time.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-goals';
const KEY = 'test-key';
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function user(timeZone = 'Europe/Kyiv', anonymous = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: anonymous,
    timeZone,
  });
  return id;
}

const goalRows = (userId: string) =>
  h.db.select().from(userWeeklyGoals).where(eq(userWeeklyGoals.userId, userId));

/** Makes slot 0 of the week a goal one match completes (W01 with target 1); `othersDone` closes slots 1 and 2. */
async function easyGoal(userId: string, week: string, othersDone = false): Promise<void> {
  await ensureWeek(h.db, userId, week, KEY);
  if (othersDone)
    await h.db
      .update(userWeeklyGoals)
      .set({ doneAt: new Date(0) })
      .where(and(eq(userWeeklyGoals.userId, userId), eq(userWeeklyGoals.weekKey, week)));
  await h.db
    .update(userWeeklyGoals)
    .set({ goalId: 'W01', target: 1, progress: 0, doneAt: null })
    .where(
      and(
        eq(userWeeklyGoals.userId, userId),
        eq(userWeeklyGoals.weekKey, week),
        eq(userWeeklyGoals.slot, 0),
      ),
    );
}

const input = (facts: Partial<SeatFacts> = {}): GoalInput => ({
  facts: {
    seat: 0,
    place: 2,
    role: null,
    cash: 0,
    exit: 'finished',
    roundsPlayed: 10,
    turnsTotal: 10,
    turnsActive: 10,
    propertiesBought: 0,
    auctionsWon: 0,
    declinedAuctionsWon: 0,
    tradesCompleted: 0,
    groupsCompleted: [],
    maxFullGroups: 0,
    maxInfra: 0,
    levelsBuilt: 0,
    fairLevelsBuilt: 0,
    rentReceived: 0,
    mortgages: 0,
    ...facts,
  },
  players: 4,
  people: false,
  friendInMatch: false,
  rematch: false,
  invitedFriendFinished: false,
});

describe('the week of a match (decision 2, D184)', () => {
  it('Sunday 23:30 in Kyiv is that week for Kyiv and the next week for Tokyo', async () => {
    const at = new Date('2027-03-07T21:30:00Z'); // Sunday 23:30 Kyiv (UTC+2), Monday 06:30 Tokyo
    const kyiv = await user('Europe/Kyiv');
    const tokyo = await user('Asia/Tokyo');
    expect(weekKey(at, 'Europe/Kyiv')).toBe('2027-W09');
    expect(weekKey(at, 'Asia/Tokyo')).toBe('2027-W10');
    await easyGoal(kyiv, '2027-W09');
    await easyGoal(tokyo, '2027-W10');
    expect((await applyGoals(h.db, kyiv, input(), at)).done).toContain('W01');
    expect((await applyGoals(h.db, tokyo, input(), at)).done).toContain('W01');
    const weeks = async (u: string) => [...new Set((await goalRows(u)).map((r) => r.weekKey))];
    expect(await weeks(kyiv)).toEqual(['2027-W09']);
    expect(await weeks(tokyo)).toEqual(['2027-W10']);
  });

  it('a completed goal stays done and gives no XP again; set goals count distinct roles', async () => {
    const u = await user();
    const at = new Date('2027-03-03T12:00:00Z');
    const week = weekKey(at, 'Europe/Kyiv');
    // The other slots are random; closed, so only W01 can complete.
    await easyGoal(u, week, true);
    expect((await applyGoals(h.db, u, input(), at)).xp).toBe(GOAL_XP);
    expect((await applyGoals(h.db, u, input(), at)).done).not.toContain('W01');
    await h.db
      .update(userWeeklyGoals)
      .set({ goalId: 'W07', target: 2, progress: 0, doneAt: null })
      .where(and(eq(userWeeklyGoals.userId, u), eq(userWeeklyGoals.slot, 1)));
    await applyGoals(h.db, u, input({ role: 'builder' }), at);
    expect((await applyGoals(h.db, u, input({ role: 'builder' }), at)).done).toEqual([]);
    expect((await applyGoals(h.db, u, input({ role: 'logist' }), at)).done).toEqual(['W07']);
    const w07 = (await goalRows(u)).find((r) => r.slot === 1);
    expect([w07?.keys, w07?.progress]).toEqual([['builder', 'logist'], 2]);
  });
});

/** A finished 4-seat match (2 humans), as the room writes it. */
async function finishedMatch(u0: string, u1: string): Promise<{ id: string; at: Date }> {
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
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', new Date());
  const [row] = await h.db.select().from(matches).where(eq(matches.id, id));
  return { id, at: row?.finishedAt ?? new Date() };
}

describe('meta job (decision 4)', () => {
  it('a completed goal adds 60 XP once, with a level-up; a rerun adds nothing', async () => {
    const a = await user();
    const b = await user();
    // a starts 1 XP short of level 5: the match XP alone already levels; the goal XP must be on top.
    await h.db.insert(userProgress).values({ userId: a, xpTotal: xpForLevel(5) - 1, level: 4 });
    const { id, at } = await finishedMatch(a, b);
    await easyGoal(a, weekKey(at, 'Europe/Kyiv'), true);
    expect(await runNextMetaJob(h.db)).toBe(id);
    const [res] = await h.db
      .select()
      .from(matchResults)
      .where(and(eq(matchResults.matchId, id), eq(matchResults.userId, a)));
    const [p] = await h.db.select().from(userProgress).where(eq(userProgress.userId, a));
    expect(res?.countedProgress).toBe(true);
    expect(p?.xpTotal).toBe(xpForLevel(5) - 1 + (res?.xp ?? 0) + GOAL_XP);
    expect(p?.level).toBe(levelOf(p?.xpTotal ?? 0).level);
    expect(p?.level).toBeGreaterThanOrEqual(5);
    // b never looked at the week's goals: the match chooses none (decision 3, first read).
    expect(await goalRows(b)).toEqual([]);

    await h.db.update(metaJobs).set({ status: 'pending' }).where(eq(metaJobs.matchId, id));
    expect(await runNextMetaJob(h.db)).toBe(id);
    const [again] = await h.db.select().from(userProgress).where(eq(userProgress.userId, a));
    expect(again?.xpTotal).toBe(p?.xpTotal);
  });
});

describe('replacement and HTTP (decisions 3, 6)', () => {
  async function call(id: string, method: string, url: string, body?: unknown) {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
    Object.assign(req, { method, url, headers: { authorization: 'Bearer x' } });
    let status = 0;
    let text = '';
    const res = {
      headersSent: false,
      writeHead(s: number) {
        status = s;
        return this;
      },
      end(chunk?: string) {
        text = chunk ?? '';
      },
    };
    const auth = {
      api: { getSession: () => Promise.resolve({ user: { id, isAnonymous: false } }) },
    } as unknown as GameAuth;
    await handleShop(
      {
        auth,
        db: h.db,
        catalogue: catalogueOf(SHOP_ITEMS),
        shopEnabled: false,
        providers: [],
      },
      req as unknown as IncomingMessage,
      res as unknown as ServerResponse,
    );
    return { status, json: text === '' ? null : (JSON.parse(text) as unknown) };
  }

  it('GET shows 2 «Гра» + 1 «Разом»; one replacement a week, never the same goal', async () => {
    const u = await user();
    const got = await call(u, 'GET', '/api/goals');
    expect(got.status).toBe(200);
    const view = got.json as Awaited<ReturnType<typeof goalsOf>>;
    expect(view.goals.map((g) => g.group)).toEqual(['game', 'game', 'together']);
    expect(view.canReplace).toBe(true);
    expect(new Date(view.resetsAt).getTime()).toBeGreaterThan(Date.now());
    const replaced = await call(u, 'POST', '/api/goals/replace', { slot: 1 });
    expect(replaced.status).toBe(200);
    const after = replaced.json as typeof view;
    expect(after.canReplace).toBe(false);
    expect(after.goals[1]?.id).not.toBe(view.goals[1]?.id);
    expect(after.goals[1]?.id).not.toBe(view.goals[0]?.id);
    expect((await call(u, 'POST', '/api/goals/replace', { slot: 0 })).json).toEqual({
      error: 'used',
    });
  });

  it('retention audit r1 M7 (З148): the «Разом» goal is replaced by a «Гра» goal', async () => {
    const u = await user();
    const before = (await call(u, 'GET', '/api/goals')).json as Awaited<ReturnType<typeof goalsOf>>;
    const replaced = await call(u, 'POST', '/api/goals/replace', { slot: 2 });
    expect(replaced.status).toBe(200);
    const after = replaced.json as typeof before;
    expect(after.goals[2]?.group).toBe('game');
    expect(after.goals.map((g) => g.id)).not.toContain(before.goals[2]?.id);
    expect(new Set(after.goals.map((g) => g.id)).size).toBe(3);
    expect(after.canReplace).toBe(false);
  });

  it('a done goal cannot be replaced', async () => {
    const u = await user();
    const now = new Date();
    const week = weekKey(now, 'Europe/Kyiv');
    await easyGoal(u, week);
    await applyGoals(h.db, u, input(), now);
    expect(await replaceGoal(h.db, u, 0, now, KEY)).toBe('done');
  });
});

describe('merge and delete (decision 5)', () => {
  it('merge keeps the account’s goals and drops the guest’s; delete removes the rows', async () => {
    const account = await user();
    const guest = await user('Europe/Kyiv', true);
    const now = new Date();
    const before = await goalsOf(h.db, account, now, KEY);
    await goalsOf(h.db, guest, now, KEY);
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect((await goalsOf(h.db, account, now, KEY)).goals).toEqual(before.goals);
    expect(await goalRows(guest)).toEqual([]);
    await h.db.transaction((tx) => deleteUsersIn(tx, [account]));
    expect(await goalRows(account)).toEqual([]);
  });
});
