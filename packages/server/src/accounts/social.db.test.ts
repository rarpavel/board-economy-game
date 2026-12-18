/**
 * #109 on Postgres: a guest signs in with Google that already has an account and is merged into it (D165) through
 * the browser flow (accounts/social.ts `done`), not only the id-token path of link.db.test.ts; a guest in a room
 * is not merged and gets no session.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuth, type GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matches, matchSeats, sessions, users } from '../db/schema.ts';
import {
  fragment,
  mockGoogleTokenEndpoint,
  nextGoogle,
  signInGuest,
  start,
  startHarness,
  testSocialLogins,
  walk,
  type Harness,
} from './social-harness.test-util.ts';
import { SOCIAL_CLAIM_PATH } from './social.ts';

let db: DbHandle;
let auth: GameAuth;
let h: Harness;
const seated = new Set<string>();

beforeAll(async () => {
  db = connect(databaseUrl());
  await migrateDb(db.db);
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: db.db,
    webOrigin: null,
    rateLimit: false,
    socialLogins: testSocialLogins,
  });
  h = await startHarness(auth, {
    db: db.db,
    webOrigin: null,
    baseURL: null,
    providers: ['google'],
    holdsSeat: (id) => seated.has(id),
  });
});
afterAll(async () => {
  await h.close();
  await db.close();
});
beforeEach(() => {
  mockGoogleTokenEndpoint();
  nextGoogle.sub = randomUUID();
  nextGoogle.email = `${randomUUID()}@gmail.test`;
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function ticket(token: string, intent: 'link' | 'signIn'): Promise<string> {
  const res = await start(h.base, token, { provider: 'google', intent, popup: false });
  expect(res.status).toBe(200);
  return ((await res.json()) as { ticket: string }).ticket;
}

/** A guest that linked Google: an account whose login is `nextGoogle.sub`. */
async function googleAccount(): Promise<{ id: string; sub: string }> {
  const g = await signInGuest(h.base);
  const sub = randomUUID();
  nextGoogle.sub = sub;
  const { done } = await walk(h.base, await ticket(g.token, 'link'));
  expect(fragment(done?.headers.get('location') ?? null)['social']).toBe('linked');
  return { id: g.id, sub };
}

async function seat(userId: string): Promise<string> {
  const id = randomUUID();
  await db.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: 'm',
    leaseUntil: new Date(),
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: 2,
    settings: {},
  });
  await db.db.insert(matchSeats).values({ matchId: id, seat: 0, userId });
  return id;
}

describe('guest signs in with Google that has an account', () => {
  it('merged (D165): seats repointed, guest gone, the claimed token is the account', async () => {
    const account = await googleAccount();
    const g = await signInGuest(h.base);
    const match = await seat(g.id);
    nextGoogle.sub = account.sub;
    const { done } = await walk(h.base, await ticket(g.token, 'signIn'));
    const f = fragment(done?.headers.get('location') ?? null);
    expect(f['social']).toBe('signedIn');

    expect(await db.db.select().from(users).where(eq(users.id, g.id))).toEqual([]);
    expect(await db.db.select().from(sessions).where(eq(sessions.userId, g.id))).toEqual([]);
    const [s] = await db.db.select().from(matchSeats).where(eq(matchSeats.matchId, match));
    expect(s?.userId).toBe(account.id);
    const [a] = await db.db.select().from(users).where(eq(users.id, account.id));
    expect(a?.guestMerges).toBe(1);

    const claim = await fetch(`${h.base}${SOCIAL_CLAIM_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: f['code'] }),
    });
    const { token } = (await claim.json()) as { token: string };
    const me = await auth.api.getSession({
      headers: new Headers({ authorization: `Bearer ${token}` }),
    });
    expect(me?.user.id).toBe(account.id);
  });

  it('a guest who sat down in a room meanwhile is not merged and gets no session (`inMatch`)', async () => {
    const account = await googleAccount();
    const g = await signInGuest(h.base);
    const t = await ticket(g.token, 'signIn');
    seated.add(g.id);
    const before = await db.db.select().from(sessions).where(eq(sessions.userId, account.id));
    nextGoogle.sub = account.sub;
    const { done } = await walk(h.base, t);
    expect(fragment(done?.headers.get('location') ?? null)).toEqual({ social: 'inMatch' });
    expect((await db.db.select().from(users).where(eq(users.id, g.id)))[0]?.isAnonymous).toBe(true);
    const after = await db.db.select().from(sessions).where(eq(sessions.userId, account.id));
    expect(after.length).toBe(before.length);
    seated.delete(g.id);
  });

  it("an account signing in with another account's login gets nothing (`otherAccount`), nobody merged", async () => {
    const a = await googleAccount();
    const b = await googleAccount();
    const [sessionOfA] = await db.db.select().from(sessions).where(eq(sessions.userId, a.id));
    const before = await db.db.select().from(sessions).where(eq(sessions.userId, b.id));
    nextGoogle.sub = b.sub;
    const { done } = await walk(h.base, await ticket(sessionOfA?.token ?? '', 'signIn'));
    expect(fragment(done?.headers.get('location') ?? null)).toEqual({ social: 'otherAccount' });
    expect((await db.db.select().from(users).where(eq(users.id, a.id))).length).toBe(1);
    expect((await db.db.select().from(users).where(eq(users.id, b.id)))[0]?.guestMerges).toBe(0);
    const after = await db.db.select().from(sessions).where(eq(sessions.userId, b.id));
    expect(after.length).toBe(before.length);
  });
});
