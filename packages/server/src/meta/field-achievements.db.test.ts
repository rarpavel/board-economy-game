/** Spec §25 З910 (D1170–D1172) on Postgres: achievements for boards, derived from the match results. */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { achievementReward } from '@rollisle/skins';
import { and, eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mergeGuestInto } from '../accounts/merge.ts';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { entitlements, matches, matchResults, userAchievements, users } from '../db/schema.ts';
import { playOut } from '../play-out.test-util.ts';
import { catalogueOf, SHOP_ITEMS } from '../shop/catalogue.ts';
import { handleShop } from '../shop/http.ts';
import { achievementsOf, type AchievementView } from './achievements-store.ts';
import { syncFieldAchievements } from './field-achievements.ts';
import { leaguePointsOfMatch } from './league-store.ts';
import { runNextMetaJob } from './worker.ts';

const T0 = new Date('2027-03-01T12:00:00Z');
const T1 = new Date('2027-03-02T12:00:00Z');
const MACHINE = 'm-field';
const BOARDS = [
  'skin.ua',
  'skin.island',
  'skin.fantasy',
  'skin.space',
  'skin.steam',
  'skin.reef',
] as const;
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function user(isAnonymous = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous,
  });
  return id;
}

/** A finished match on `skin` (null = recorded before the board could be chosen), as the meta job left it. */
async function past(
  userId: string,
  skin: string | null,
  { counted = true, won = false }: { readonly counted?: boolean; readonly won?: boolean } = {},
): Promise<void> {
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: MACHINE,
    leaseUntil: T0,
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
    seats: 4,
    settings: { seats: 4, limitMin: 40, ...(skin === null ? {} : { skin }) },
    finishedAt: T0,
  });
  await h.db.insert(matchResults).values({
    matchId: id,
    seat: 0,
    userId,
    place: won ? 1 : 2,
    xp: counted ? 100 : 0,
    xpBreakdown: {},
    countedWin: won,
    countedProgress: counted,
    leagueEligible: false,
    finishedAt: T0,
    facts: {},
  });
}

/** A finished 4-seat match on `skin` through the meta job: seats 0 and 1 are people. */
async function played(u0: string, u1: string, skin: string, clockMs: number): Promise<string> {
  const m = playOut(31);
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 4,
    settings: { seats: 4, limitMin: 40, skin },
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
  expect(await runNextMetaJob(h.db)).toBe(id);
  return id;
}

/** The F ids unlocked in the database. */
const open = async (userId: string): Promise<string[]> =>
  (
    await h.db
      .select()
      .from(userAchievements)
      .where(and(eq(userAchievements.userId, userId), like(userAchievements.achId, 'F%')))
  )
    .filter((r) => r.unlockedAt !== null)
    .map((r) => r.achId)
    .sort();
const row = async (userId: string, id: string): Promise<AchievementView | undefined> =>
  (await achievementsOf(h.db, userId)).find((v) => v.id === id);
const rewards = async (userId: string): Promise<string[]> =>
  (await h.db.select().from(entitlements).where(eq(entitlements.userId, userId)))
    .filter((r) => r.source === 'achievement')
    .map((r) => r.itemId)
    .sort();
const rewardIds = (...ids: string[]): (string | undefined)[] =>
  ids.map((id) => achievementReward(id)?.id).sort();

describe('syncFieldAchievements (З910)', () => {
  it('D1171: counted matches only; no recorded board is «Україна»; an unknown board gives nothing', async () => {
    const a = await user();
    await past(a, null);
    await past(a, 'skin.space', { counted: false, won: true });
    await past(a, 'skin.paid', { won: true });
    expect(await syncFieldAchievements(h.db, a, T0)).toEqual(['F01']);
    expect(await row(a, 'F01')).toEqual({
      id: 'F01',
      count: 1,
      target: 1,
      unlockedAt: T0.toISOString(),
    });
    expect(await row(a, 'F04')).toEqual({ id: 'F04', count: 0, target: 1, unlockedAt: null });
    expect(await row(a, 'F91')).toMatchObject({ count: 1, target: 6 });
    expect(await row(a, 'F92')).toMatchObject({ count: 0, target: 6, left: [...BOARDS] });
  });

  it('D1170: locked «all boards» name the missing ones in catalogue order; a repeated board counts once', async () => {
    const a = await user();
    await past(a, 'skin.steam', { won: true });
    await past(a, 'skin.steam', { won: true });
    await past(a, 'skin.island');
    expect((await syncFieldAchievements(h.db, a, T0)).sort()).toEqual(['F02', 'F05']);
    expect(await row(a, 'F91')).toEqual({
      id: 'F91',
      count: 2,
      target: 6,
      unlockedAt: null,
      left: ['skin.ua', 'skin.fantasy', 'skin.space', 'skin.reef'],
    });
    expect(await row(a, 'F92')).toMatchObject({
      count: 1,
      left: ['skin.ua', 'skin.island', 'skin.fantasy', 'skin.space', 'skin.reef'],
    });
  });

  it('every board won opens all 8 with one reward each; a second or parallel call adds nothing', async () => {
    const a = await user();
    for (const b of BOARDS) await past(a, b, { won: true });
    const all = ['F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F91', 'F92'];
    const [x, y] = await Promise.all([
      syncFieldAchievements(h.db, a, T0),
      syncFieldAchievements(h.db, a, T0),
    ]);
    expect([...x, ...y].sort()).toEqual(all);
    expect(await syncFieldAchievements(h.db, a, T1)).toEqual([]);
    expect(await rewards(a)).toEqual(rewardIds(...all));
    expect(await row(a, 'F91')).toEqual({
      id: 'F91',
      count: 6,
      target: 6,
      unlockedAt: T0.toISOString(),
    });
    expect(await row(a, 'F92')).not.toHaveProperty('left');
  });

  it('D1172: an open «Усі поля» stays open with its date when a new board raises the target', async () => {
    const a = await user();
    // Opened when there were 4 boards.
    for (const b of BOARDS.slice(0, 4)) await past(a, b);
    await h.db
      .insert(userAchievements)
      .values({ userId: a, achId: 'F91', count: 4, unlockedAt: T0 });
    expect(await syncFieldAchievements(h.db, a, T1)).not.toContain('F91');
    const view = await row(a, 'F91');
    expect(view).toMatchObject({ target: 6, unlockedAt: T0.toISOString() });
    expect(view).not.toHaveProperty('left');
  });

  it("a merged guest's boards complete the account's set at the next sync", async () => {
    const [guest, account] = [await user(true), await user()];
    for (const b of BOARDS.slice(0, 3)) await past(guest, b, { won: true });
    for (const b of BOARDS.slice(3)) await past(account, b);
    await syncFieldAchievements(h.db, guest, T0);
    await syncFieldAchievements(h.db, account, T0);
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect(await syncFieldAchievements(h.db, account, T1)).toEqual(['F91']);
    expect(await rewards(account)).toEqual(
      rewardIds('F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F91'),
    );
    expect(await row(account, 'F92')).toMatchObject({ count: 3, left: BOARDS.slice(3) });
  });
});

describe('where it runs (D1171)', () => {
  it('a match on a field already played names nothing, though earlier matches had every field', async () => {
    const a = await user();
    for (const skin of BOARDS) await past(a, skin);
    const id = await played(a, await user(), 'skin.ua', 45 * 60_000);
    const [mine] = await h.db
      .select()
      .from(matchResults)
      .where(and(eq(matchResults.matchId, id), eq(matchResults.userId, a)));
    const named = (mine?.xpBreakdown as { fields?: string[] }).fields ?? [];
    expect(named.filter((x) => /^F0|F91/.test(x))).toEqual([]);
    expect((await achievementsOf(h.db, a)).find((v) => v.id === 'F91')?.unlockedAt).toBeTruthy();
  });

  it('the meta job opens everything owed, but the results name only what this match gave', async () => {
    const [a, b] = [await user(), await user()];
    for (const s of BOARDS) if (s !== 'skin.steam') await past(a, s);
    const id = await played(a, b, 'skin.steam', 45 * 60_000);
    const results = await h.db.select().from(matchResults).where(eq(matchResults.matchId, id));
    const named = (userId: string): string[] =>
      (
        (results.find((r) => r.userId === userId)?.xpBreakdown as { fields?: string[] }).fields ??
        []
      )
        .filter((x) => x.startsWith('F'))
        .sort();
    expect(named(a)).toEqual(['F05', 'F91']);
    expect(named(b)).toEqual(['F05']);
    expect(await open(a)).toEqual(['F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F91']);
    // Never in `unlocked`: a room and a client from before З910 read that and have no text for them.
    const told = await leaguePointsOfMatch(h.db, id);
    expect(told?.find((r) => r.seat === 0)?.fields).toEqual(['F05', 'F91']);
    expect(told?.find((r) => r.seat === 0)?.rewards?.unlocked.join()).toMatch(/^G01/);
    expect(told?.flatMap((r) => r.rewards?.unlocked ?? []).join()).not.toContain('F');

    // Too short to count (M7): it gives no board.
    const [c, d] = [await user(), await user()];
    await played(c, d, 'skin.steam', 60_000);
    expect(await open(c)).toEqual([]);
  });

  it('GET /api/profile/achievements shows past matches at once: 37 rows, the boards last, later ones apart', async () => {
    const a = await user();
    await past(a, 'skin.fantasy');
    const req = Object.assign(Readable.from([]), {
      method: 'GET',
      url: '/api/profile/achievements',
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
      api: { getSession: () => Promise.resolve({ user: { id: a } }) },
    } as unknown as GameAuth;
    await handleShop(
      { auth, db: h.db, catalogue: catalogueOf(SHOP_ITEMS), shopEnabled: false, providers: [] },
      req as unknown as IncomingMessage,
      res as unknown as ServerResponse,
    );
    expect(answer.status).toBe(200);
    const { achievements: list, more } = JSON.parse(answer.body) as Record<
      'achievements' | 'more',
      AchievementView[]
    >;
    expect(list).toHaveLength(37);
    // З960: a client of before the sixth board has no text for its achievement, so it comes apart.
    expect(more.map((v) => v.id)).toEqual(['F06']);
    expect(list.slice(30).map((v) => v.id)).toEqual([
      'F01',
      'F02',
      'F03',
      'F04',
      'F05',
      'F91',
      'F92',
    ]);
    expect(list.filter((v) => v.unlockedAt !== null).map((v) => v.id)).toEqual(['F03']);
    expect(await rewards(a)).toEqual(rewardIds('F03'));
  });
});
