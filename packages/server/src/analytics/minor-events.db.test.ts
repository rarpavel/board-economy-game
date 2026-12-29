/**
 * Player data on Postgres (spec §25 З505–З507): statistics are never taken from 13–17 (D765), events go with
 * the deleted user and follow a merged guest (D766), and support can correct a wrong age once (D768).
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { deleteUsersIn } from '../accounts/delete.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { correctToAdult, exportUser } from '../accounts/support.ts';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { analyticsEvents, moderationLog, users } from '../db/schema.ts';
import { RULES } from '../retention/rules.ts';
import { PgAnalytics, userPid } from './analytics.ts';
import { handleAnalytics } from './http.ts';

const KEY = 'k'.repeat(32);
const NOW = new Date('2027-04-03T10:00:00Z');
const TEEN = new Date('2029-01-01T00:00:00Z');

let h: DbHandle;
let analytics: PgAnalytics;
let server: Server;
let base: string;
let now = NOW;
beforeAll(async () => {
  vi.stubEnv('ANALYTICS_PID_KEY', KEY);
  h = connect(databaseUrl());
  await migrateDb(h.db);
  analytics = new PgAnalytics(h.db, KEY, () => now);
  // The bearer token is the user id.
  const auth = {
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get('authorization')?.replace('Bearer ', '') ?? '';
        const [user] = await h.db.select().from(users).where(eq(users.id, id));
        return user === undefined ? null : { user };
      },
    },
  } as unknown as GameAuth;
  server = createServer((req, res) => {
    void handleAnalytics({ auth, db: h.db, limits: null, analytics, now: () => now }, req, res);
  });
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

const call = (id: string, path: string, method: string, body?: object): Promise<Response> =>
  fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${id}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const consent = (id: string, on: boolean) =>
  call(id, '/api/profile/analytics-consent', 'PUT', { consent: on });
const eventsOf = (id: string) =>
  h.db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.userPid, userPid(id, KEY)));

describe('13–17 (D765)', () => {
  it('cannot turn statistics on; an earlier consent counts for nothing, also after the 18th birthday', async () => {
    now = NOW;
    const teen = await user({ minorUntil: TEEN });
    const refused = await consent(teen, true);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: 'minor' });
    expect((await consent(teen, false)).status).toBe(204);

    const before = await user({ minorUntil: TEEN, analyticsConsentAt: NOW });
    const read = await call(before, '/api/profile/analytics-consent', 'GET');
    expect(await read.json()).toEqual({ consent: false, allowed: false });
    await analytics.track(before, 'level_up', { level: 2 });
    now = new Date('2029-02-01T00:00:00Z');
    await analytics.track(before, 'level_up', { level: 3 });
    expect(await eventsOf(before)).toEqual([]);

    // Asked again as an adult: the new answer counts.
    expect((await consent(before, true)).status).toBe(204);
    await analytics.track(before, 'level_up', { level: 4 });
    expect(await eventsOf(before)).toHaveLength(1);
    now = NOW;
  });
});

describe('events and their player (D766)', () => {
  it('are deleted with the user, and only theirs', async () => {
    const gone = await user({ analyticsConsentAt: NOW });
    const stays = await user({ analyticsConsentAt: NOW });
    for (const id of [gone, stays]) await analytics.track(id, 'level_up', { level: 2 });
    await h.db.transaction((tx) => deleteUsersIn(tx, [gone]));
    expect(await eventsOf(gone)).toEqual([]);
    expect(await eventsOf(stays)).toHaveLength(1);
  });

  it('follow a guest into the account and are in the copy of the data', async () => {
    const guest = await user({ isAnonymous: true, analyticsConsentAt: NOW });
    // З824: only an account with statistics on takes them.
    const account = await user({ isAnonymous: false, analyticsConsentAt: NOW });
    await analytics.track(guest, 'level_up', { level: 2 });
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect(await eventsOf(guest)).toEqual([]);
    expect(await eventsOf(account)).toHaveLength(1);
    expect((await exportUser(h.db, account))?.['statistics']).toEqual([
      { at: NOW, event: 'level_up', platform: null, appVersion: null, locale: null },
    ]);
  });
});

describe('the inviter in the events of invited players (D766)', () => {
  it('moves to the account with the guest and goes when the account is deleted', async () => {
    const guest = await user({ isAnonymous: true });
    // З824: only an account that agreed is named.
    const account = await user({ isAnonymous: false, analyticsConsentAt: NOW });
    const friend = await user({ analyticsConsentAt: NOW });
    const invite = { invite_id: 'i1', inviter_pid: userPid(guest, KEY) };
    await analytics.track(friend, 'invite_first_roll', invite);
    const props = async () => (await eventsOf(friend)).map((e) => e.props);
    await mergeGuestInto(h.db, guest, account);
    expect(await props()).toEqual([{ ...invite, inviter_pid: userPid(account, KEY) }]);
    await h.db.transaction((tx) => deleteUsersIn(tx, [account]));
    expect(await props()).toEqual([{ invite_id: 'i1' }]);
  });
});

describe('a wrong age (D768)', () => {
  it('is corrected once, for accounts only, with a log line and without the old consent', async () => {
    const account = await user({
      isAnonymous: false,
      minorUntil: TEEN,
      analyticsConsentAt: NOW,
    });
    expect(await correctToAdult(h.db, account, 'operator', NOW)).toBe('corrected');
    const [u] = await h.db.select().from(users).where(eq(users.id, account));
    expect([u?.minorUntil, u?.analyticsConsentAt]).toEqual([null, null]);
    const log = await h.db
      .select({ action: moderationLog.action })
      .from(moderationLog)
      .where(eq(moderationLog.targetUser, account));
    expect(log).toEqual([{ action: 'correct-age' }]);

    expect(await correctToAdult(h.db, account, 'operator', NOW)).toBe('notMinor');
    await h.db.update(users).set({ minorUntil: TEEN }).where(eq(users.id, account));
    expect(await correctToAdult(h.db, account, 'operator', NOW)).toBe('already');
    const guest = await user({ isAnonymous: true, minorUntil: TEEN });
    expect(await correctToAdult(h.db, guest, 'operator', NOW)).toBe('guest');
    expect(await correctToAdult(h.db, randomUUID(), 'operator', NOW)).toBe('missing');
  });

  it('stays in the log while the account does, so it is once for good', async () => {
    const later = new Date('2029-06-01T00:00:00Z');
    const [account, gone] = [await user({ minorUntil: TEEN }), await user({ minorUntil: TEEN })];
    for (const id of [account, gone])
      await h.db.update(users).set({ isAnonymous: false }).where(eq(users.id, id));
    for (const id of [account, gone]) await correctToAdult(h.db, id, 'operator', NOW);
    const [left] = await h.db
      .select({ id: moderationLog.id })
      .from(moderationLog)
      .where(eq(moderationLog.targetUser, gone));
    await h.db.transaction((tx) => deleteUsersIn(tx, [gone]));
    await RULES.find((r) => r.name === 'oldModerationLog')?.deleteBatch(h.db, later, 1000);
    const rows = async (where: SQL) => h.db.select().from(moderationLog).where(where);
    expect(await rows(eq(moderationLog.targetUser, account))).toHaveLength(1);
    expect(left).toBeDefined();
    expect(await rows(eq(moderationLog.id, left?.id ?? ''))).toEqual([]);
  });
});
