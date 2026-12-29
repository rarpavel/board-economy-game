/** З823: statistics off erases the player's own events at once, and nothing of anyone else's. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { analyticsCounters, analyticsEvents, users } from '../db/schema.ts';
import { consentOf, countOne, PgAnalytics, setConsent } from './analytics.ts';

const NOW = new Date('2027-03-03T12:00:00Z');
let h: DbHandle;
let analytics: PgAnalytics;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  analytics = new PgAnalytics(h.db, 'test-analytics-pid-key-0123456789abcdef', () => NOW);
});
afterAll(async () => {
  await h.close();
});

async function agreed(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    analyticsConsentAt: NOW,
  });
  return id;
}

const eventsOf = (id: string) =>
  h.db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.userPid, analytics.pid(id)));

const appOpen = {
  name: 'app_open' as const,
  ts: NOW.getTime(),
  session_id: 's_0123456789',
  platform: 'web' as const,
  app_version: '0.3.1',
  locale: 'uk' as const,
  props: { is_new: false, days_since_last: 2, entry: 'direct' as const },
};

describe('statistics off (З823)', () => {
  it('erases every event of that player; other players, their invite events and the counters stay', async () => {
    const [leaves, stays, invited] = [await agreed(), await agreed(), await agreed()];
    for (const id of [leaves, stays]) {
      await analytics.track(id, 'level_up', { level: 2 }, new Date('2026-05-01T00:00:00Z'));
      expect(await analytics.ingest(id, [appOpen])).toBe(true);
    }
    await analytics.track(invited, 'invite_first_roll', {
      invite_id: 'i1',
      inviter_pid: analytics.pid(leaves),
    });
    await countOne(h.db, 'consent_granted', 'web', NOW);
    const others = async () => [await eventsOf(stays), await eventsOf(invited)];
    const counters = () => h.db.select().from(analyticsCounters);
    const total = async () => (await h.db.select().from(analyticsEvents)).length;
    const before = { others: await others(), counters: await counters(), total: await total() };
    expect(before.others.map((e) => e.length)).toEqual([2, 1]);

    await analytics.withdraw(leaves);

    expect(await eventsOf(leaves)).toEqual([]);
    // З825: the invited player's event stays and only stops naming the inviter who turned statistics off.
    const [staying, friends] = before.others;
    expect(await others()).toEqual([staying, [{ ...friends?.[0], props: { invite_id: 'i1' } }]]);
    expect(await counters()).toEqual(before.counters);
    expect(await total()).toBe(before.total - 2);
    expect(await consentOf(h.db, leaves, NOW)).toBe(false);
    expect(await consentOf(h.db, stays, NOW)).toBe(true);
  });

  it('leaves nothing when events arrive at the same moment, and a new consent starts from zero', async () => {
    for (let i = 0; i < 20; i++) {
      const id = await agreed();
      await Promise.all([
        analytics.ingest(id, [appOpen]),
        analytics.withdraw(id),
        analytics.track(id, 'level_up', { level: 2 }),
      ]);
      expect(await eventsOf(id)).toEqual([]);
    }
    const id = await agreed();
    await analytics.track(id, 'level_up', { level: 2 });
    await analytics.withdraw(id);
    await setConsent(h.db, id, true, NOW);
    await analytics.track(id, 'level_up', { level: 3 });
    expect((await eventsOf(id)).map((e) => e.props)).toEqual([{ level: 3 }]);
  });
});
