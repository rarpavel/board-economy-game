/**
 * «Вказано не той вік» on Postgres (DPIA К2, spec §25 З840–З841): the game gives a signed-in player a one-use code,
 * support finds the player by it and a person corrects the age; the code itself changes and tells nothing.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { moderationLog, users, verifications } from '../db/schema.ts';
import type { RateLimitStore } from '../rate-limit.ts';
import {
  AGE_CODE_TTL_MS,
  AGE_CODES_PER_USER,
  createAgeCode as make,
  handleAgeCode,
} from './age-code.ts';
import { deleteUsersIn } from './delete.ts';
import { correctToAdult, correctToTeen, findUsers, needsAgeCode } from './support.ts';

const NOW = new Date('2027-04-03T10:00:00Z');
const TEEN = new Date('2029-01-01T00:00:00Z');
const LATE = new Date(NOW.getTime() + AGE_CODE_TTL_MS + 1);

let h: DbHandle;
let server: Server;
let base: string;
const hits = new Map<string, number>();
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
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
  const limits = {
    hit: async (key: string, _window: number, max: number) => {
      const n = (hits.get(key) ?? 0) + 1;
      hits.set(key, n);
      return { allowed: n <= max, retryAfterMs: 1000 };
    },
  } as unknown as RateLimitStore;
  server = createServer((req, res) => void handleAgeCode(auth, h.db, limits, req, res));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(over: Partial<typeof users.$inferInsert> = {}): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'N',
    nick: 'N',
    email: `${id}@example.invalid`,
    isAnonymous: true,
    ...over,
  });
  return id;
}
const createAgeCode = async (...args: Parameters<typeof make>) =>
  (await make(...args)) ?? expect.fail('no code');
const row = async (id: string) =>
  (await h.db.select().from(users).where(eq(users.id, id)))[0] ?? expect.fail('no user');
const ask = (id: string, method = 'POST') =>
  fetch(base, { method, headers: { authorization: `Bearer ${id}` } });
const ids = async (code: string, now = NOW) => (await findUsers(h.db, code, now)).map((u) => u.id);

describe('the code from the game', () => {
  it('finds its player, whatever the case, until a week passes; it looks alike for a teen and an adult', async () => {
    const [teen, adult] = [await user({ minorUntil: TEEN }), await user()];
    const bodies = [];
    for (const id of [teen, adult]) {
      const res = await ask(id);
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const body = (await res.json()) as { code: string; expiresAt: string };
      expect(body.code).toMatch(/^AGE-[A-Z0-9]{8}$/);
      expect(await ids(` ${body.code.toLowerCase()} `, new Date())).toEqual([id]);
      bodies.push(Object.keys(body));
    }
    expect(bodies[0]).toEqual(bodies[1]);
    // Asking changes nothing.
    expect((await row(teen)).minorUntil).toEqual(TEEN);

    const { code } = await createAgeCode(h.db, teen, NOW);
    expect(await ids(code)).toEqual([teen]);
    expect(await ids(code, LATE)).toEqual([]);
  });

  it('a new code cancels the previous one; the codes go with the player', async () => {
    const id = await user();
    const first = await createAgeCode(h.db, id, NOW);
    const second = await createAgeCode(h.db, id, NOW);
    expect([await ids(first.code), await ids(second.code)]).toEqual([[], [id]]);
    // Two asks at once leave one code too.
    await Promise.all([make(h.db, id, NOW), make(h.db, id, NOW)]);
    expect(await h.db.select().from(verifications).where(eq(verifications.value, id))).toHaveLength(
      1,
    );
    await h.db.transaction((tx) => deleteUsersIn(tx, [id]));
    expect(await make(h.db, id, NOW)).toBeNull();
    expect(await h.db.select().from(verifications).where(eq(verifications.value, id))).toEqual([]);
  });

  it('needs a session that is not being deleted, a POST, and is limited per player', async () => {
    expect((await ask('nobody')).status).toBe(401);
    expect((await ask(await user({ deletionAt: TEEN }))).status).toBe(403);
    const id = await user();
    expect((await ask(id, 'GET')).status).toBe(405);
    for (let i = 0; i < AGE_CODES_PER_USER.max; i++) expect((await ask(id)).status).toBe(200);
    expect((await ask(id)).status).toBe(429);
  });
});

describe('support corrects by the code', () => {
  it('a guest to an adult: once, with a log line, and the code is used up', async () => {
    const id = await user({ minorUntil: TEEN, analyticsConsentAt: NOW });
    expect(await correctToAdult(h.db, id, 'operator', NOW)).toBe('guest');
    const { code } = await createAgeCode(h.db, id, NOW);
    expect(await correctToAdult(h.db, code, 'operator', LATE)).toBe('badCode');
    expect((await row(id)).minorUntil).toEqual(TEEN);
    expect(await correctToAdult(h.db, code, 'operator', NOW)).toBe('corrected');
    const u = await row(id);
    expect([u.minorUntil, u.analyticsConsentAt]).toEqual([null, null]);
    const log = await h.db
      .select({ action: moderationLog.action, reason: moderationLog.reason })
      .from(moderationLog)
      .where(eq(moderationLog.targetUser, id));
    expect(log).toEqual([{ action: 'correct-age', reason: 'statement with a code from the game' }]);
    expect(await correctToAdult(h.db, code, 'operator', NOW)).toBe('badCode');

    await h.db.update(users).set({ minorUntil: TEEN }).where(eq(users.id, id));
    const again = await createAgeCode(h.db, id, NOW);
    expect(await correctToAdult(h.db, again.code, 'operator', NOW)).toBe('already');
    expect((await row(id)).minorUntil).toEqual(TEEN);
  });

  it('of two runs with one code only one corrects', async () => {
    const id = await user({ minorUntil: TEEN });
    const { code } = await createAgeCode(h.db, id, NOW);
    const done = await Promise.all([
      correctToAdult(h.db, code, 'operator', NOW),
      correctToAdult(h.db, code, 'operator', NOW),
    ]);
    expect(done.sort()).toEqual(['badCode', 'corrected']);
  });

  it('a Google account by the code; an account with its own email only from that email', async () => {
    const google = await user({ isAnonymous: false, minorUntil: TEEN });
    const mail = await user({ isAnonymous: false, emailVerified: true, minorUntil: TEEN });
    const codes = [
      (await createAgeCode(h.db, google, NOW)).code,
      (await createAgeCode(h.db, mail, NOW)).code,
    ];
    expect(await correctToAdult(h.db, codes[0] ?? '', 'operator', NOW)).toBe('corrected');
    expect(await correctToAdult(h.db, codes[1] ?? '', 'operator', NOW)).toBe('email');
    expect((await row(mail)).minorUntil).toEqual(TEEN);
    expect(await correctToAdult(h.db, mail, 'operator', NOW)).toBe('corrected');
  });

  it('an «adult» of 13–17: the month the mode ends, online status off, no consent', async () => {
    const id = await user({ analyticsConsentAt: NOW });
    const { code } = await createAgeCode(h.db, id, NOW);
    expect(await correctToTeen(h.db, code, '2011-13', NOW)).toBe('badMonth');
    expect(await correctToTeen(h.db, code, '2014-04', NOW)).toBe('under13');
    expect(await correctToTeen(h.db, code, '2009-03', NOW)).toBe('adult');
    expect(await correctToTeen(h.db, id, '2010-12', NOW)).toBe('guest');
    expect((await row(id)).minorUntil).toBeNull();
    expect(await correctToTeen(h.db, code, '2010-12', NOW)).toBe('corrected');
    const u = await row(id);
    expect([u.minorUntil, u.showOnline, u.analyticsConsentAt]).toEqual([TEEN, false, null]);
    const next = await createAgeCode(h.db, id, NOW);
    expect(await correctToTeen(h.db, next.code, '2009-06', NOW)).toBe('already');
    expect((await row(id)).minorUntil).toEqual(TEEN);
  });

  it('who needs a code: no email of their own; after a restore the log is repeated by id', async () => {
    const guest = await user({ minorUntil: TEEN });
    const google = await user({ isAnonymous: false });
    const mail = await user({ isAnonymous: false, emailVerified: true });
    const needs = [guest, google, mail, randomUUID()].map((id) => needsAgeCode(h.db, id));
    expect(await Promise.all(needs)).toEqual([true, true, false, false]);
    expect(await correctToAdult(h.db, guest, 'operator', NOW, true)).toBe('corrected');
    expect(await correctToTeen(h.db, guest, '2010-12', NOW, true)).toBe('corrected');
    expect((await row(guest)).minorUntil).toEqual(TEEN);
  });
});
