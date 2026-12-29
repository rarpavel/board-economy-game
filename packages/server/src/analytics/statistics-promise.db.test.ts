/**
 * З824: statistics hold only what the Privacy Policy promises. An inviter is named only if they agreed, an account with
 * statistics off takes no guest's events, and a player corrected to 13–17 leaves none. Only that player's events go.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAgeCode } from '../accounts/age-code.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { correctToTeen } from '../accounts/support.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { analyticsEvents, users } from '../db/schema.ts';
import { createInvite } from '../invites/invites.ts';
import { PgAnalytics } from './analytics.ts';
import { roomAnalytics } from './room-events.ts';

const KEY = 'k'.repeat(32);
const NOW = new Date();
const TEEN = new Date(Date.UTC(NOW.getUTCFullYear() + 2, 0, 1));
let h: DbHandle;
let analytics: PgAnalytics;

beforeAll(async () => {
  vi.stubEnv('ANALYTICS_PID_KEY', KEY);
  h = connect(databaseUrl());
  await migrateDb(h.db);
  analytics = new PgAnalytics(h.db, KEY);
});
afterAll(async () => {
  vi.unstubAllEnvs();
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
const total = async () => (await h.db.select().from(analyticsEvents)).length;

describe('the inviter in invite_first_roll', () => {
  it.each([
    ['agreed', { analyticsConsentAt: NOW }, true],
    ['did not agree', {}, false],
    ['is 13–17', { minorUntil: TEEN }, false],
    ['is 13–17 with an old consent', { minorUntil: TEEN, analyticsConsentAt: NOW }, false],
  ] as const)('who %s', async (_who, over, named) => {
    const host = await user(over);
    const friend = await user({ analyticsConsentAt: NOW });
    const id = await createInvite(h.db, {
      kind: 'call_friend',
      roomId: randomUUID(),
      createdBy: host,
      expiresAt: new Date(Date.now() + 60_000),
      seat: 2,
    });
    roomAnalytics(h.db, analytics).inviteFirstRoll(friend, id);
    await vi.waitFor(async () => expect(await eventsOf(friend)).toHaveLength(1));
    expect((await eventsOf(friend))[0]?.props).toEqual({
      invite_id: id,
      ...(named ? { inviter_pid: analytics.pid(host) } : {}),
    });
  });
});

describe('a guest who agreed signs in to an account', () => {
  it.each([
    ['with statistics off', {}, 0],
    ['of 13–17', { minorUntil: TEEN, analyticsConsentAt: NOW }, 0],
    ['with statistics on', { analyticsConsentAt: NOW }, 1],
  ] as const)('%s', async (_what, over, moved) => {
    const guest = await user({ isAnonymous: true, analyticsConsentAt: NOW });
    const other = await user({ isAnonymous: true, analyticsConsentAt: NOW });
    const account = await user({ isAnonymous: false, ...over });
    for (const id of [guest, other]) await analytics.track(id, 'level_up', { level: 2 });
    const friend = await user({ analyticsConsentAt: NOW });
    const invite = { invite_id: 'i1', inviter_pid: analytics.pid(guest) };
    await analytics.track(friend, 'invite_first_roll', invite);
    const [before, others] = [await total(), await eventsOf(other)];
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect(await eventsOf(guest)).toEqual([]);
    expect(await eventsOf(account)).toHaveLength(moved);
    expect(await eventsOf(other)).toEqual(others);
    expect(await total()).toBe(before - 1 + moved);
    // The friend's own event stays; it names the account only if the account agreed.
    expect((await eventsOf(friend)).map((e) => e.props)).toEqual([
      moved === 1 ? { ...invite, inviter_pid: analytics.pid(account) } : { invite_id: 'i1' },
    ]);
  });
});

it('support corrects an «adult» to 13–17: their events go, only theirs; a refusal erases nothing', async () => {
  const teen = await user({ isAnonymous: true, analyticsConsentAt: NOW });
  const other = await user({ analyticsConsentAt: NOW });
  for (const id of [teen, other]) await analytics.track(id, 'level_up', { level: 2 });
  const [before, others] = [await total(), await eventsOf(other)];
  const code = (await createAgeCode(h.db, teen, NOW))?.code ?? '';
  const year = NOW.getUTCFullYear();
  expect(await correctToTeen(h.db, code, `${year - 30}-01`, NOW)).toBe('adult');
  expect(await eventsOf(teen)).toHaveLength(1);
  expect(await correctToTeen(h.db, code, `${year - 15}-01`, NOW)).toBe('corrected');
  expect(await eventsOf(teen)).toEqual([]);
  expect(await eventsOf(other)).toEqual(others);
  expect(await total()).toBe(before - 1);
});
