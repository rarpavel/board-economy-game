/** #100 decision 7 on Postgres: the dashboard views and the metrics script on seeded events. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { analyticsEvents, users } from '../db/schema.ts';
import { runNextMetaJob } from '../meta/worker.ts';
import { playOut } from '../play-out.test-util.ts';
import { formatMetrics, readMetrics } from './metrics.ts';

const DAY = 86_400_000;
/** Real time: the views decide by now() whether a D1/D7 cohort is due. */
const now = new Date();
const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
/** Monday 4 weeks before the current week: all seeded days below fall inside the 8-week window. */
const base = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY - 28 * DAY;
const at = (d: number, h = 12): Date => new Date(base + d * DAY + h * 3_600_000);

let h: DbHandle;
const rows: (typeof analyticsEvents.$inferInsert)[] = [];
const ev = (pid: string, name: string, props: Record<string, unknown>, ts: Date): void => {
  rows.push({ ts, name, userPid: pid, props });
};
const pid = (): string => randomUUID().replaceAll('-', '').padEnd(64, '0');
const match = (): string => randomUUID();
const end = (p: string, m: string, first: boolean, realMin: number, ts: Date): void =>
  ev(p, 'game_end', { match_id: m, is_first_match: first, real_min: realMin, clock_min: 40 }, ts);

/** Retention audit r1 H5 (З149): the first match and the returns come from the game's own match tables. */
const MACHINE = 'm-metrics';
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
/** A 45-minute match of `user` and three bots started at `start`; played to the end (meta job run) or not. */
async function play(user: string, start: Date, finished: boolean): Promise<void> {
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
      { seat: 0, userId: user, tokenHash: null, botLevel: null },
      { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    start,
  );
  if (!finished) return;
  const m = playOut(31);
  await appendActions(h.db, id, MACHINE, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', new Date(start.getTime() + 45 * 60_000));
  expect(await runNextMetaJob(h.db)).toBe(id);
}

beforeAll(async () => {
  h = connect(databaseUrl());
  // The seed below wipes analytics_events: only ever on a throwaway test database.
  const [db] = (await h.db.execute(sql`select current_database() as name`)).rows as {
    name: string;
  }[];
  if (!db?.name.endsWith('_test')) throw new Error(`refusing to wipe ${db?.name ?? '?'}`);
  await migrateDb(h.db);
  // Files run one at a time; other files' events (fixed 2027 dates) would fall into this window.
  await h.db.execute(sql`delete from analytics_events`);
  // The same for matches: other files' matches would count as first matches and returns in the window.
  await h.db.execute(sql`delete from matches`);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);

  // From the match tables (other numbers than the consent-based events above, so the script must read these):
  // 10 players whose first match is on day 0, 7 of them played to the end; 4 play again the next day; on days 6–8
  // two come back (day 7 and day 8); one more starts today (not due, outside the window).
  const players = await Promise.all(Array.from({ length: 10 }, account));
  for (const [i, u] of players.entries()) {
    await play(u, at(0, 10), i < 7);
    if (i < 4) await play(u, at(1, 20), false);
    if (i === 0) await play(u, at(7, 1), false);
    if (i === 1) await play(u, at(8, 12), false);
  }
  await play(await account(), now, false);

  // D1/D7: 10 players first seen on day 0; 3 come back the next day, 1 a week later.
  const cohort = Array.from({ length: 10 }, pid);
  cohort.forEach((p, i) => {
    ev(p, 'app_open', { is_new: true }, at(0));
    if (i < 3) ev(p, 'app_open', { is_new: false }, at(1, 20));
    if (i === 0) ev(p, 'app_open', { is_new: false }, at(7, 1));
    if (i === 1) ev(p, 'app_open', { is_new: false }, at(0, 18)); // same day: not D1
  });
  // 2 more first seen today: in a view cohort, not due yet and outside the window.
  ev(pid(), 'app_open', { is_new: true }, now);
  ev(pid(), 'app_open', { is_new: true }, now);

  // First matches: 5 start, 3 finish. The first one's start repeats on reconnect across Monday 00:00 UTC.
  const firsts = Array.from({ length: 5 }, () => ({ p: pid(), m: match() }));
  firsts.forEach(({ p, m }, i) => {
    ev(p, 'game_start', { match_id: m, humans: 1, is_first_match: true }, at(13, 23));
    if (i === 0) ev(p, 'game_start', { match_id: m, humans: 1, is_first_match: true }, at(14, 1));
    if (i < 3) end(p, m, true, i === 0 ? 70 : 40, at(14, 2));
  });

  // A room with two humans (two reports of one match) that ends and rematches; a 3-human room without one;
  // a 2-human room that never reaches the summary (not a finished match).
  const a = pid();
  const b = pid();
  const room = match();
  for (const p of [a, b])
    ev(p, 'game_start', { match_id: room, humans: 2, is_first_match: false }, at(15));
  for (const p of [a, b]) end(p, room, false, 50, at(15, 13));
  ev(a, 'rematch', { match_id: room, ready: 2, of: 2, started: true }, at(15, 13));
  ev(b, 'rematch', { match_id: room, ready: 2, of: 2, started: true }, at(15, 13));
  const room2 = match();
  ev(a, 'game_start', { match_id: room2, humans: 3, is_first_match: false }, at(16));
  end(a, room2, false, 55, at(16, 13));
  ev(a, 'rematch', { match_id: room2, ready: 1, of: 3, started: false }, at(16, 13));
  ev(b, 'game_start', { match_id: match(), humans: 2, is_first_match: false }, at(16));

  // Invites: one host makes two; 3 invitees roll (x through both invites), one link is opened twice.
  const i1 = 'AbCdEf1234';
  const i2 = 'ZyXwVu9876';
  ev(a, 'invite_created', { kind: 'link', invite_id: i1 }, at(17));
  ev(a, 'invite_created', { kind: 'code', invite_id: i2 }, at(17));
  const [x, y, z] = [pid(), pid(), pid()];
  ev(x, 'invite_opened', { invite_id: i1 }, at(17, 13));
  ev(y, 'invite_opened', { invite_id: i1 }, at(17, 13));
  for (const [p, i] of [
    [x, i1],
    [x, i2],
    [y, i1],
    [z, i2],
  ] as const)
    ev(p, 'invite_first_roll', { invite_id: i, inviter_pid: a }, at(17, 14));

  // Outside the window (too old, or the current week): ignored by the script.
  const old = match();
  ev(pid(), 'game_start', { match_id: old, humans: 4, is_first_match: false }, at(-70));
  end(pid(), old, false, 90, at(-70, 13));
  const live = match();
  ev(a, 'game_start', { match_id: live, humans: 4, is_first_match: false }, now);
  end(a, live, false, 90, now);

  await h.db.insert(analyticsEvents).values(rows);
});
afterAll(async () => {
  await h.db.execute(sql`delete from analytics_events`);
  await h.close();
});

const sum = async (view: string, cols: string[]) => {
  const list = cols.map((c) => `coalesce(sum(${c}), 0)::int as ${c}`).join(', ');
  return (
    await h.db.execute(
      sql.raw(
        `select ${list} from ${view} where week >= current_date - 90 and week < current_date - 7`,
      ),
    )
  ).rows[0];
};

describe('analytics views (#100 decision 7)', () => {
  it('each view counts what its target needs', async () => {
    expect(await sum('v_d1_d7', ['cohort', 'cohort_d1', 'd1', 'cohort_d7', 'd7'])).toEqual({
      cohort: 10,
      cohort_d1: 10,
      d1: 3,
      cohort_d7: 10,
      d7: 1,
    });
    expect(await sum('v_first_match_finished', ['started', 'finished'])).toEqual({
      started: 5,
      finished: 3,
    });
    expect(await sum('v_humans_ge2', ['matches', 'with_humans'])).toEqual({
      matches: 5,
      with_humans: 2,
    });
    expect(await sum('v_rematch', ['matches', 'rematched'])).toEqual({ matches: 2, rematched: 1 });
    const funnel = (
      await h.db.execute(
        sql`select invite_id, kind, opened, first_rolls from v_invite_funnel order by invite_id`,
      )
    ).rows;
    expect(funnel).toEqual([
      { invite_id: 'AbCdEf1234', kind: 'link', opened: 2, first_rolls: 2 },
      { invite_id: 'ZyXwVu9876', kind: 'code', opened: 0, first_rolls: 2 },
    ]);
  });

  it('the metrics script reads the window and gives the verdict', async () => {
    const m = await readMetrics(h.db, now);
    const by = Object.fromEntries(m.targets.map((t) => [t.key, t.value]));
    expect(by).toEqual({
      // Retention audit r1 H5 (З149): from v_first_match_daily and v_returns_daily.
      firstMatch: 7000,
      d1: 4000,
      d7: 2000,
      humans: Math.floor((2 * 10_000) / 5),
      rematch: 5000,
      invitees: 300,
      duration: 50,
    });
    expect(m.weeksWithData).toBeLessThan(8);
    expect(m.verdict).toBe('notEnoughData');
    expect(formatMetrics(m)).toContain('Правило 8 тижнів (D187): ще замало даних');
  });
});
