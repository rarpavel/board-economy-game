/**
 * З1030 on Postgres: a page that lost its token starts a sign-in with no session, while this address's cookie still
 * holds its guest (З331). The rules of a merge stay: a guest at a table is refused, another one goes into the account.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import {
  fragment,
  Jar,
  mockGoogleTokenEndpoint,
  nextGoogle,
  start,
  startHarness,
  testSocialLogins,
  walk,
  WEB,
  type Harness,
} from './social-harness.test-util.ts';
import { SOCIAL_GO_PATH, SOCIAL_START_PATH } from './social.ts';

let db: DbHandle;
let auth: GameAuth;
let h: Harness;
const seated = new Set<string>();
const holdsSeat = (id: string): boolean => seated.has(id);

beforeAll(async () => {
  db = connect(databaseUrl());
  await migrateDb(db.db);
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: db.db,
    webOrigin: null,
    rateLimit: false,
    socialLogins: testSocialLogins,
    emailSender: () => Promise.resolve(),
    holdsSeat,
  });
  h = await startHarness(auth, {
    db: db.db,
    webOrigin: null,
    baseURL: null,
    providers: ['google'],
    holdsSeat,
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
  seated.clear();
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${h.base}${path}`, {
    method: 'POST',
    headers: { origin: WEB, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

async function cookieGuest(): Promise<{ id: string; token: string; jar: Jar }> {
  const res = await post(`${AUTH_BASE_PATH}/sign-in/anonymous`, {});
  const jar = new Jar();
  jar.take(res);
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { id: body.user.id, token: body.token, jar };
}

/** An account with the Google login that `nextGoogle` names. */
async function googleAccount(): Promise<void> {
  const g = await cookieGuest();
  const res = await start(h.base, g.token, { provider: 'google', intent: 'link', popup: false });
  await walk(h.base, ((await res.json()) as { ticket: string }).ticket);
}

/** The whole flow with no token, the browser sending its cookies to every navigation. */
async function signInWith(jar: Jar): Promise<Record<string, string>> {
  const res = await post(SOCIAL_START_PATH, { provider: 'google', intent: 'signIn', popup: false });
  const { ticket } = (await res.json()) as { ticket: string };
  const follow = async (url: string): Promise<string> => {
    const r = await fetch(url, { redirect: 'manual', headers: { cookie: jar.header() } });
    jar.take(r);
    return r.headers.get('location') ?? '';
  };
  const go = await fetch(`${h.base}${SOCIAL_GO_PATH}`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      origin: WEB,
      cookie: jar.header(),
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ ticket }).toString(),
  });
  jar.take(go);
  const state = new URL(go.headers.get('location') ?? '').searchParams.get('state') ?? '';
  const done = await follow(`${h.base}${AUTH_BASE_PATH}/callback/google?code=c0de&state=${state}`);
  return fragment(await follow(done));
}
const guestRows = (id: string) => db.db.select().from(users).where(eq(users.id, id));

it('Google: the cookie guest at a table is not left behind, `inMatch`', async () => {
  await googleAccount();
  const g = await cookieGuest();
  seated.add(g.id);
  expect(await signInWith(g.jar)).toEqual({ social: 'inMatch' });
  expect(await guestRows(g.id)).toHaveLength(1);
});

it('Google: the cookie guest not at a table goes into the account', async () => {
  await googleAccount();
  const g = await cookieGuest();
  expect((await signInWith(g.jar))['social']).toBe('signedIn');
  expect(await guestRows(g.id)).toEqual([]);
});

it('the email code: the cookie guest at a table is refused before the code is looked at', async () => {
  const g = await cookieGuest();
  seated.add(g.id);
  const body = { email: `${randomUUID()}@example.com`, otp: '123456' };
  const cookie = { cookie: g.jar.header() };
  expect((await post(`${AUTH_BASE_PATH}/sign-in/email-otp`, body, cookie)).status).toBe(409);
  seated.clear();
  expect((await post(`${AUTH_BASE_PATH}/sign-in/email-otp`, body, cookie)).status).not.toBe(409);
});
