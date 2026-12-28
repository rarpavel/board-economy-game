/** З821 on Postgres: the daily run empties the fields the game no longer needs and leaves the rows and the rest alone. */
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { accounts, pushSubscriptions, sessions, users } from '../db/schema.ts';
import { RULES, type RetentionRuleName } from './rules.ts';

const NOW = new Date('2028-06-15T00:00:00Z');
const DAY = 86_400_000;
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function run(name: RetentionRuleName, now = NOW): Promise<void> {
  const rule = RULES.find((r) => r.name === name);
  if (rule === undefined) throw new Error(name);
  while ((await rule.deleteBatch(h.db, now, 100)) === 100);
  expect(await rule.count(h.db, now)).toBe(0);
}

async function user(values: Partial<typeof users.$inferInsert> = {}): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p', ...values });
  return id;
}

async function session(userId: string, createdAt: Date): Promise<string> {
  const id = randomUUID();
  await h.db.insert(sessions).values({
    id,
    userId,
    token: randomUUID(),
    createdAt,
    updatedAt: createdAt,
    expiresAt: new Date(NOW.getTime() + 90 * DAY),
    ipAddress: '203.0.113.7',
    userAgent: 'Firefox',
  });
  return id;
}

it('a session loses its IP and browser 30 days after the sign-in and stays signed in', async () => {
  const u = await user();
  const old = await session(u, new Date(NOW.getTime() - 31 * DAY));
  const young = await session(u, new Date(NOW.getTime() - 29 * DAY));
  const [before] = await h.db.select().from(sessions).where(eq(sessions.id, old));
  await run('sessionDevices');
  const [after] = await h.db.select().from(sessions).where(eq(sessions.id, old));
  expect(after).toEqual({ ...before, ipAddress: null, userAgent: null });
  const [kept] = await h.db.select().from(sessions).where(eq(sessions.id, young));
  expect(kept).toMatchObject({ ipAddress: '203.0.113.7', userAgent: 'Firefox' });
});

it('old push browsers and Google tokens go; the subscription, the login and other providers stay', async () => {
  const u = await user();
  await h.db.insert(pushSubscriptions).values({
    userId: u,
    endpoint: `https://fcm.googleapis.com/fcm/send/${u}`,
    p256dh: 'p',
    auth: 'a',
    userAgent: 'Firefox',
  });
  const tokens = {
    userId: u,
    accountId: u,
    accessToken: 'at',
    refreshToken: 'rt',
    idToken: 'it',
    accessTokenExpiresAt: NOW,
    refreshTokenExpiresAt: NOW,
    scope: 'email',
  };
  await h.db.insert(accounts).values({ ...tokens, id: `g-${u}`, providerId: 'google' });
  await h.db.insert(accounts).values({ ...tokens, id: `a-${u}`, providerId: 'apple' });
  await run('pushUserAgents');
  await run('googleTokens');
  const [sub] = await h.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, u));
  expect(sub).toMatchObject({ p256dh: 'p', auth: 'a', userAgent: null });
  const [google] = await h.db
    .select()
    .from(accounts)
    .where(eq(accounts.id, `g-${u}`));
  expect(google).toMatchObject({
    accountId: u,
    scope: 'email',
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  });
  const [apple] = await h.db
    .select()
    .from(accounts)
    .where(eq(accounts.id, `a-${u}`));
  expect(apple?.refreshToken).toBe('rt');
});

it('the 18th birthday month goes on its day (UTC), not before; a consent given before 18 keeps it', async () => {
  const month = new Date('2028-06-01T00:00:00Z');
  const grown = await user({ minorUntil: month });
  const consentAfter = await user({ minorUntil: month, analyticsConsentAt: month });
  const consentBefore = await user({
    minorUntil: month,
    analyticsConsentAt: new Date(month.getTime() - 1),
  });
  const teen = await user({ minorUntil: new Date('2028-07-01T00:00:00Z') });
  const stored = async (id: string) =>
    (await h.db.select({ m: users.minorUntil }).from(users).where(eq(users.id, id)))[0]?.m;

  await run('pastMinorUntil', new Date(month.getTime() - 1));
  expect(await stored(grown)).toEqual(month);
  await run('pastMinorUntil', month);
  expect(await stored(grown)).toBeNull();
  expect(await stored(consentAfter)).toBeNull();
  expect(await stored(consentBefore)).toEqual(month);
  expect(await stored(teen)).not.toBeNull();
});

it('a new 13–17 answer written at the same moment is not erased', async () => {
  const id = await user({ minorUntil: new Date('2028-06-01T00:00:00Z') });
  const later = new Date('2029-01-01T00:00:00Z');
  let sweep: Promise<void> | undefined;
  await h.db.transaction(async (tx) => {
    await tx.update(users).set({ minorUntil: later }).where(eq(users.id, id));
    sweep = run('pastMinorUntil');
    // The sweep now waits for this row.
    for (let i = 0; i < 200; i++) {
      const r = await h.db.execute<{ n: number }>(
        sql`select count(*)::int as n from pg_stat_activity
          where wait_event_type = 'Lock' and query like 'update users set minor_until%'`,
      );
      if ((r.rows[0]?.n ?? 0) > 0) return;
      await new Promise((res) => setTimeout(res, 25));
    }
    throw new Error('the sweep never waited');
  });
  await sweep;
  const [u] = await h.db.select({ m: users.minorUntil }).from(users).where(eq(users.id, id));
  expect(u?.m).toEqual(later);
});
