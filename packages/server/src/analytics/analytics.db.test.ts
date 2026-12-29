/** #100 part 1 on Postgres: consent gate, batch ingest, server events, anonymous counters, pid, retention. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { analyticsCounters, analyticsEvents, users } from '../db/schema.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { RULES } from '../retention/rules.ts';
import { PgAnalytics, userPid } from './analytics.ts';
import { handleAnalytics } from './http.ts';

const KEY = 'test-analytics-pid-key-0123456789abcdef';
const T0 = new Date('2027-03-03T12:00:00Z');
let now = T0;

let h: DbHandle;
let server: Server;
let base = '';
let analytics: PgAnalytics;
let limits = new MemoryRateLimitStore();
/** Bearer token = user id (the fake session). */
const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const token = headers.get('authorization')?.replace(/^Bearer /, '');
      return token === undefined ? null : { user: { id: token } };
    },
  },
} as unknown as GameAuth;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  analytics = new PgAnalytics(h.db, KEY, () => now);
  server = createServer((req, res) => {
    void handleAnalytics({ auth, db: h.db, limits, analytics, now: () => now }, req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(timeZone = 'Europe/Kyiv'): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    timeZone,
  });
  return id;
}

const event = (
  ts: number,
  props: unknown = { is_new: false, days_since_last: 2, entry: 'direct' },
) => ({
  name: 'app_open',
  ts,
  session_id: 's_0123456789',
  platform: 'web',
  app_version: '0.3.1',
  locale: 'uk',
  props,
});

const post = (token: string | null, path: string, body: unknown, ip?: string) =>
  fetch(`${base}${path}`, {
    method: path.endsWith('consent') ? 'PUT' : 'POST',
    headers: {
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      ...(ip === undefined ? {} : { 'x-rollisle-client-ip': ip }),
    },
    body: JSON.stringify(body),
  });

const eventsOf = (pid: string) =>
  h.db.select().from(analyticsEvents).where(eq(analyticsEvents.userPid, pid));

describe('analytics (#100 part 1)', () => {
  it('pid is a keyed HMAC: stable per user, not the id, different with another key', () => {
    const id = randomUUID();
    expect(userPid(id, KEY)).toBe(userPid(id, KEY));
    expect(userPid(id, KEY)).toMatch(/^[0-9a-f]{64}$/);
    expect(userPid(id, KEY)).not.toContain(id);
    expect(userPid(id, `${KEY}x`)).not.toBe(userPid(id, KEY));
  });

  it('no consent: 403 and nothing written; consent: the batch lands in order; withdrawal stops it at once', async () => {
    now = T0;
    const u = await user();
    const pid = userPid(u, KEY);
    expect((await post(u, '/api/events', { events: [event(T0.getTime())] })).status).toBe(403);
    expect(await eventsOf(pid)).toEqual([]);

    expect((await post(u, '/api/profile/analytics-consent', { consent: true })).status).toBe(204);
    const read = await fetch(`${base}/api/profile/analytics-consent`, {
      headers: { authorization: `Bearer ${u}` },
    });
    expect(await read.json()).toEqual({ consent: true });
    // Buffered events keep their own time; one from the future is clamped to now.
    const batch = [
      event(T0.getTime() - 400 * 86_400_000),
      event(T0.getTime() - 60_000),
      event(T0.getTime() - 1_000),
      event(T0.getTime() + 3_600_000),
    ];
    expect((await post(u, '/api/events', { events: batch })).status).toBe(204);
    const rows = (await eventsOf(pid)).sort((a, b) => a.id - b.id);
    expect(rows.map((r) => r.ts.getTime())).toEqual([
      T0.getTime() - 60_000,
      T0.getTime() - 1_000,
      T0.getTime(),
    ]);
    expect(rows[0]).toMatchObject({
      name: 'app_open',
      sessionId: 's_0123456789',
      platform: 'web',
      appVersion: '0.3.1',
      locale: 'uk',
      accountWeek: '2027-W09',
      props: { is_new: false, days_since_last: 2, entry: 'direct' },
    });

    expect((await post(u, '/api/profile/analytics-consent', { consent: false })).status).toBe(204);
    expect((await post(u, '/api/events', { events: [event(T0.getTime())] })).status).toBe(403);
    // З823: what was collected before goes too.
    expect(await eventsOf(pid)).toEqual([]);
  });

  it('a bad event refuses the whole batch; no session is 401; server events are not accepted from clients', async () => {
    now = T0;
    const u = await user();
    await post(u, '/api/profile/analytics-consent', { consent: true });
    const ok = event(T0.getTime());
    expect((await post(u, '/api/events', { events: [ok, { ...ok, nick: 'Оля' }] })).status).toBe(
      400,
    );
    expect(
      (await post(u, '/api/events', { events: [ok, { ...ok, name: 'game_end', props: {} }] }))
        .status,
    ).toBe(400);
    expect((await post(null, '/api/events', { events: [ok] })).status).toBe(401);
    expect(await eventsOf(userPid(u, KEY))).toEqual([]);
  });

  it('server events: written only with consent, with the account week of its time zone', async () => {
    // Sunday 23:30 UTC is already Monday in Kyiv.
    const at = new Date('2027-03-07T23:30:00Z');
    const yes = await user('Europe/Kyiv');
    const no = await user();
    await post(yes, '/api/profile/analytics-consent', { consent: true });
    await analytics.track(yes, 'level_up', { level: 3 }, at);
    await analytics.track(no, 'level_up', { level: 3 }, at);
    const [row] = await eventsOf(userPid(yes, KEY));
    expect(row).toMatchObject({ name: 'level_up', accountWeek: '2027-W10', props: { level: 3 } });
    expect(row?.sessionId).toBeNull();
    expect(await eventsOf(userPid(no, KEY))).toEqual([]);
  });

  it('anonymous counters: platform only, +1 per day, unknown name 404, extra field 400, rate limited per IP', async () => {
    now = T0;
    limits = new MemoryRateLimitStore();
    const day = '2027-03-03';
    const before = async () =>
      (
        await h.db
          .select({ n: analyticsCounters.n })
          .from(analyticsCounters)
          .where(
            sql`${analyticsCounters.day} = ${day} and name = 'age_gate_blocked' and platform = 'ios'`,
          )
      )[0]?.n ?? 0;
    const n0 = await before();
    const ip = '203.0.113.20';
    expect(
      (await post(null, '/api/counters/age-gate-blocked', { platform: 'ios' }, ip)).status,
    ).toBe(204);
    expect(
      (await post(null, '/api/counters/age-gate-blocked', { platform: 'ios' }, ip)).status,
    ).toBe(204);
    expect(await before()).toBe(n0 + 2);
    expect(
      (await post(null, '/api/counters/consent-granted', { platform: 'web' }, ip)).status,
    ).toBe(204);
    expect((await post(null, '/api/counters/nope', { platform: 'ios' }, ip)).status).toBe(404);
    expect(
      (await post(null, '/api/counters/age-gate-blocked', { platform: 'ios', age: 11 }, ip)).status,
    ).toBe(400);
    // 4 posts counted so far from this IP (a bad body counts, an unknown name is refused first): 16 more reach 20.
    for (let i = 0; i < 16; i++)
      expect(
        (await post(null, '/api/counters/consent-later', { platform: 'web' }, ip)).status,
      ).toBe(204);
    expect((await post(null, '/api/counters/consent-later', { platform: 'web' }, ip)).status).toBe(
      429,
    );
  });

  it('no column can hold a nick, email, age or IP; retention drops events after 13 months', async () => {
    const cols = await h.db.execute<{ column_name: string }>(
      sql`select column_name from information_schema.columns where table_name in ('analytics_events', 'analytics_counters')`,
    );
    const names = cols.rows.map((r) => r.column_name);
    for (const bad of ['nick', 'email', 'age', 'ip', 'user_id', 'device_id'])
      expect(names).not.toContain(bad);

    const u = await user();
    await post(u, '/api/profile/analytics-consent', { consent: true });
    await analytics.track(u, 'level_up', { level: 1 }, new Date('2026-01-01T00:00:00Z'));
    await analytics.track(u, 'level_up', { level: 2 }, new Date('2027-01-01T00:00:00Z'));
    const rule = RULES.find((r) => r.name === 'oldAnalyticsEvents');
    if (rule === undefined) throw new Error('no rule');
    await rule.deleteBatch(h.db, T0, 1000);
    const left = await eventsOf(userPid(u, KEY));
    expect(left.map((r) => (r.props as { level: number }).level)).toEqual([2]);
  });
});
