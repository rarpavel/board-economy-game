/** #100 decision 7 on Postgres: the dashboard views and the metrics script on seeded events. */
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { analyticsEvents } from '../db/schema.ts';
import { formatMetrics, readMetrics } from './metrics.ts';

const DAY = 86_400_000;
/** Real time: the views decide by now() whether a D1/D7 cohort is due. */
const now = new Date();
const daysAgo = (d: number, h = 12): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h) - d * DAY);

let h: DbHandle;
const rows: (typeof analyticsEvents.$inferInsert)[] = [];
const ev = (pid: string, name: string, props: Record<string, unknown>, ts: Date): void => {
  rows.push({ ts, name, userPid: pid, props });
};
const pid = (): string => randomUUID().replaceAll('-', '').padEnd(64, '0');
const match = (): string => randomUUID();
const end = (p: string, m: string, first: boolean, realMin: number, ts: Date): void =>
  ev(p, 'game_end', { match_id: m, is_first_match: first, real_min: realMin, clock_min: 40 }, ts);

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  // Files run one at a time; other files' events (fixed 2027 dates) would fall into this window.
  await h.db.execute(sql`delete from analytics_events`);

  // D1/D7: 10 players first seen 20 days ago; 3 come back the next day, 1 a week later.
  // 2 more first seen today: in the cohort, not yet due for D1 or D7.
  const cohort = Array.from({ length: 10 }, pid);
  cohort.forEach((p, i) => {
    ev(p, 'app_open', { is_new: true }, daysAgo(20));
    if (i < 3) ev(p, 'app_open', { is_new: false }, daysAgo(19, 20));
    if (i === 0) ev(p, 'app_open', { is_new: false }, daysAgo(13, 1));
    if (i === 1) ev(p, 'app_open', { is_new: false }, daysAgo(20, 18)); // same day: not D1
  });
  ev(pid(), 'app_open', { is_new: true }, daysAgo(0));
  ev(pid(), 'app_open', { is_new: true }, daysAgo(0));

  // First matches: 5 start, 3 finish (one start event repeats on reconnect).
  const firsts = Array.from({ length: 5 }, () => ({ p: pid(), m: match() }));
  firsts.forEach(({ p, m }, i) => {
    ev(p, 'game_start', { match_id: m, humans: 1, is_first_match: true }, daysAgo(10));
    if (i === 0)
      ev(p, 'game_start', { match_id: m, humans: 1, is_first_match: true }, daysAgo(10, 13));
    if (i < 3) end(p, m, true, i === 0 ? 70 : 40, daysAgo(10, 13));
  });

  // A room with two humans (two start events, one match) that ends and rematches, and one that ends without.
  const a = pid();
  const b = pid();
  const room = match();
  for (const p of [a, b])
    ev(p, 'game_start', { match_id: room, humans: 2, is_first_match: false }, daysAgo(5));
  for (const p of [a, b]) end(p, room, false, 50, daysAgo(5, 13));
  ev(a, 'rematch', { match_id: room, ready: 2, of: 2, started: true }, daysAgo(5, 13));
  ev(b, 'rematch', { match_id: room, ready: 2, of: 2, started: true }, daysAgo(5, 13));
  const room2 = match();
  ev(a, 'game_start', { match_id: room2, humans: 3, is_first_match: false }, daysAgo(4));
  end(a, room2, false, 55, daysAgo(4, 13));
  ev(a, 'rematch', { match_id: room2, ready: 1, of: 3, started: false }, daysAgo(4, 13));

  // Invites: the host makes two; 3 invitees roll (one of them twice), one link is opened twice.
  const i1 = 'AbCdEf1234';
  const i2 = 'ZyXwVu9876';
  ev(a, 'invite_created', { kind: 'link', invite_id: i1 }, daysAgo(3));
  ev(a, 'invite_created', { kind: 'code', invite_id: i2 }, daysAgo(3));
  const [x, y, z] = [pid(), pid(), pid()];
  ev(x, 'invite_opened', { invite_id: i1 }, daysAgo(3, 13));
  ev(y, 'invite_opened', { invite_id: i1 }, daysAgo(3, 13));
  for (const [p, i] of [
    [x, i1],
    [x, i1],
    [y, i1],
    [z, i2],
  ] as const)
    ev(p, 'invite_first_roll', { invite_id: i, inviter_pid: a }, daysAgo(3, 14));

  // Outside the 8-week window: ignored.
  ev(pid(), 'game_start', { match_id: match(), humans: 4, is_first_match: true }, daysAgo(70));

  await h.db.insert(analyticsEvents).values(rows);
});
afterAll(async () => {
  await h.db.execute(sql`delete from analytics_events`);
  await h.close();
});

const sum = async (view: string, cols: string[]) => {
  const list = cols.map((c) => `coalesce(sum(${c}), 0)::int as ${c}`).join(', ');
  return (
    await h.db.execute(sql.raw(`select ${list} from ${view} where week >= current_date - 60`))
  ).rows[0];
};

describe('analytics views (#100 decision 7)', () => {
  it('each view counts what its target needs', async () => {
    expect(await sum('v_d1_d7', ['cohort', 'cohort_d1', 'd1', 'cohort_d7', 'd7'])).toEqual({
      cohort: 12,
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
      matches: 7,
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
      { invite_id: 'ZyXwVu9876', kind: 'code', opened: 0, first_rolls: 1 },
    ]);
  });

  it('the metrics script reads the window and gives the verdict', async () => {
    const m = await readMetrics(h.db, now);
    const by = Object.fromEntries(m.targets.map((t) => [t.key, t.value]));
    expect(by).toEqual({
      firstMatch: 6000,
      d1: 3000,
      d7: 1000,
      humans: Math.floor((2 * 10_000) / 7),
      rematch: 5000,
      invitees: 300,
      duration: 50,
    });
    expect(m.weeksWithData).toBeLessThan(8);
    expect(m.verdict).toBe('notEnoughData');
    expect(formatMetrics(m)).toContain('Правило 8 тижнів (D187): ще замало даних');
  });
});
