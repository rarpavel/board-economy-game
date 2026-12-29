/**
 * З825: once statistics are off or the player is known to be 13–17, their events and their number as an inviter go,
 * whatever the way. Only theirs: another player's events never change.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mergeGuestInto } from '../accounts/merge.ts';
import { correctToAdult } from '../accounts/support.ts';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { analyticsEvents, users } from '../db/schema.ts';
import { handleMeMinor } from '../profile.ts';
import { RULES } from '../retention/rules.ts';
import { PgAnalytics } from './analytics.ts';

const KEY = 'k'.repeat(32);
const NOW = new Date();
const TEEN = new Date(Date.UTC(NOW.getUTCFullYear() + 2, 0, 1));
let h: DbHandle;
let analytics: PgAnalytics;
let server: Server;
let base: string;

beforeAll(async () => {
  vi.stubEnv('ANALYTICS_PID_KEY', KEY);
  h = connect(databaseUrl());
  await migrateDb(h.db);
  analytics = new PgAnalytics(h.db, KEY);
  const auth = {
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = (headers.get('authorization') ?? '').replace('Bearer ', '');
        const [user] = await h.db.select().from(users).where(eq(users.id, id));
        return user === undefined ? null : { user };
      },
    },
  } as unknown as GameAuth;
  server = createServer((req, res) => void handleMeMinor(auth, req, res, h.db));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(over: Partial<typeof users.$inferInsert> = {}): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p', ...over });
  return id;
}
const eventsOf = (id: string) =>
  h.db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.userPid, analytics.pid(id)));
/** A player with an event of their own, and a friend whose event names them as the inviter. */
async function withEvents(over: Partial<typeof users.$inferInsert>) {
  const id = await user({ analyticsConsentAt: NOW });
  const friend = await user({ analyticsConsentAt: NOW });
  await analytics.track(id, 'level_up', { level: 2 });
  await analytics.track(friend, 'invite_first_roll', {
    invite_id: 'i1',
    inviter_pid: analytics.pid(id),
  });
  if (Object.keys(over).length > 0) await h.db.update(users).set(over).where(eq(users.id, id));
  const named = async () =>
    (await eventsOf(friend)).map((e) => 'inviter_pid' in (e.props as object));
  return { id, named };
}

describe('statistics off or 13–17 leaves no old events (З825)', () => {
  it('a guest says 13–17 in the game', async () => {
    const guest = await withEvents({ isAnonymous: true });
    const other = await withEvents({});
    const res = await fetch(base, {
      method: 'POST',
      headers: { authorization: `Bearer ${guest.id}` },
      body: JSON.stringify({ minorUntil: TEEN.toISOString().slice(0, 10) }),
    });
    expect(res.status).toBe(200);
    expect(await eventsOf(guest.id)).toEqual([]);
    expect(await guest.named()).toEqual([false]);
    expect(await eventsOf(other.id)).toHaveLength(1);
    expect(await other.named()).toEqual([true]);
  });

  it('a 13–17 guest signs in to an adult account with statistics on: the account is 13–17 now', async () => {
    const guest = await withEvents({ isAnonymous: true, minorUntil: TEEN });
    const account = await withEvents({ isAnonymous: false });
    const other = await withEvents({});
    expect(await mergeGuestInto(h.db, guest.id, account.id)).toBe('merged');
    for (const p of [guest, account]) {
      expect(await eventsOf(p.id)).toEqual([]);
      expect(await p.named()).toEqual([false]);
    }
    expect(await eventsOf(other.id)).toHaveLength(1);
    expect(await other.named()).toEqual([true]);
  });

  it('what a guest with statistics off still had does not move to an account with statistics on', async () => {
    const guest = await withEvents({ isAnonymous: true, analyticsConsentAt: null });
    const account = await withEvents({ isAnonymous: false });
    expect(await mergeGuestInto(h.db, guest.id, account.id)).toBe('merged');
    expect(await eventsOf(guest.id)).toEqual([]);
    expect(await eventsOf(account.id)).toHaveLength(1);
  });

  it('two players who invited each other turn it off at the same moment', async () => {
    for (let i = 0; i < 20; i++) {
      const pair = [
        await user({ analyticsConsentAt: NOW }),
        await user({ analyticsConsentAt: NOW }),
      ] as const;
      const name = (who: string, by: string) =>
        analytics.track(who, 'invite_first_roll', {
          invite_id: 'i1',
          inviter_pid: analytics.pid(by),
        });
      await name(pair[0], pair[1]);
      await name(pair[1], pair[0]);
      await Promise.all(pair.map((id) => analytics.withdraw(id)));
      for (const id of pair) expect(await eventsOf(id)).toEqual([]);
    }
  });

  it('support corrects 13–17 to an adult: statistics go off until the player agrees again', async () => {
    const p = await withEvents({ isAnonymous: false, minorUntil: TEEN });
    const other = await withEvents({});
    expect(await correctToAdult(h.db, p.id, 'operator', NOW)).toBe('corrected');
    expect(await eventsOf(p.id)).toEqual([]);
    expect(await p.named()).toEqual([false]);
    expect(await eventsOf(other.id)).toHaveLength(1);
  });

  it('the daily check clears what any other way left, and nobody else', async () => {
    const off = await withEvents({ analyticsConsentAt: null });
    const teen = await withEvents({ minorUntil: TEEN });
    const on = await withEvents({});
    // An event whose player is not in the database (or was written under another key) is not this rule's business.
    const stranger = randomUUID();
    await h.db
      .insert(analyticsEvents)
      .values({ ts: NOW, name: 'level_up', userPid: stranger, accountWeek: 'w', props: {} });
    const rule = RULES.find((r) => r.name === 'statisticsOff');
    expect(await rule?.count(h.db, NOW)).toBeGreaterThanOrEqual(2);
    expect(await rule?.deleteBatch(h.db, NOW, 1)).toBe(1);
    await rule?.deleteBatch(h.db, NOW, 1000);
    expect(await rule?.count(h.db, NOW)).toBe(0);
    for (const p of [off, teen]) {
      expect(await eventsOf(p.id)).toEqual([]);
      expect(await p.named()).toEqual([false]);
    }
    expect(await eventsOf(on.id)).toHaveLength(1);
    expect(await on.named()).toEqual([true]);
    expect(
      await h.db.select().from(analyticsEvents).where(eq(analyticsEvents.userPid, stranger)),
    ).toHaveLength(1);
  });
});
