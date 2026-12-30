/**
 * З1130: a provider's sign-in ends in the browser that began it. `go` leaves a one-flow cookie; `done` and a browser's
 * `claim` need it, so the addresses of one flow do nothing anywhere else.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { accounts, users } from '../db/schema.ts';
import {
  fragment,
  Jar,
  mockGoogleTokenEndpoint,
  nextGoogle,
  start,
  startHarness,
  testSocialLogins,
  WEB,
  type Harness,
} from './social-harness.test-util.ts';
import { SOCIAL_CLAIM_PATH, SOCIAL_GO_PATH } from './social.ts';

let db: DbHandle;
let auth: GameAuth;
let h: Harness;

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
    holdsSeat: () => false,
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

interface Player {
  readonly id: string;
  readonly token: string;
  readonly jar: Jar;
}

async function guest(body: object = {}): Promise<Player> {
  const res = await fetch(`${h.base}${AUTH_BASE_PATH}/sign-in/anonymous`, {
    method: 'POST',
    headers: { origin: WEB, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const jar = new Jar();
  jar.take(res);
  const { token, user } = (await res.json()) as { token: string; user: { id: string } };
  return { id: user.id, token, jar };
}

/** One navigation of the browser that has `jar`; where it is sent next. */
async function open(jar: Jar, url: string): Promise<string> {
  const res = await fetch(url, { redirect: 'manual', headers: { cookie: jar.header() } });
  jar.take(res);
  return res.headers.get('location') ?? '';
}

/** `start` and `go` in the browser that has `jar`; the address the provider is asked to return to. */
async function toProvider(jar: Jar, token: string, intent: 'link' | 'signIn'): Promise<string> {
  const res = await start(h.base, token, { provider: 'google', intent, popup: false });
  const { ticket } = (await res.json()) as { ticket: string };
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
  return `${h.base}${AUTH_BASE_PATH}/callback/google?state=${state}`;
}

/** An account with a new login (`nextGoogle` names it from here on), in its own browser with the session cookie. */
async function account(): Promise<Player> {
  nextGoogle.sub = randomUUID();
  nextGoogle.email = `${nextGoogle.sub}@gmail.test`;
  const g = await guest();
  const back = await open(g.jar, `${await toProvider(g.jar, g.token, 'link')}&code=c0de`);
  expect(fragment(await open(g.jar, back))).toEqual({ social: 'linked' });
  return g;
}

/** `done` of a sign-in begun by `p`, before anybody opened it. */
async function doneOf(p: Player): Promise<string> {
  const back = await toProvider(p.jar, p.token, 'signIn');
  const done = new URL(await open(p.jar, `${back}&error=access_denied`));
  done.searchParams.delete('error');
  return done.toString();
}

const userOf = async (id: string) =>
  (await db.db.select().from(users).where(eq(users.id, id)))[0] ?? null;

const NEW_BROWSER = { 'sec-fetch-site': 'same-origin' };
const OLD_BROWSER = { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_1 like Mac OS X)' };

/** The claim as the page sends it. */
const claim = (
  code: string | undefined,
  jar: Jar,
  browser: Record<string, string> = NEW_BROWSER,
): Promise<Response> =>
  fetch(`${h.base}${SOCIAL_CLAIM_PATH}`, {
    method: 'POST',
    headers: {
      origin: h.base,
      ...browser,
      'content-type': 'application/json',
      cookie: jar.header(),
    },
    body: JSON.stringify({ code }),
  });

describe('the end of a flow in another browser', () => {
  it('`done` changes nobody there and keeps its session', async () => {
    const other = await account();
    const before = await userOf(other.id);
    const cookies = other.jar.header();
    const g = await guest({ minorUntil: `${new Date().getUTCFullYear() + 3}-01-01` });
    expect(fragment(await open(other.jar, await doneOf(g)))).toEqual({ social: 'failed' });
    expect(await userOf(other.id)).toEqual(before);
    expect((await userOf(g.id))?.isAnonymous).toBe(true);
    expect(other.jar.header()).toBe(cookies);
  });

  it("nor does `done` with another flow's cookie", async () => {
    const other = await account();
    await toProvider(other.jar, other.token, 'signIn');
    const g = await guest();
    expect(fragment(await open(other.jar, await doneOf(g)))).toEqual({ social: 'failed' });
    expect((await userOf(other.id))?.guestMerges).toBe(0);
    expect(await userOf(g.id)).not.toBeNull();
  });

  it('a code is not claimed there: no token, no cookie; with or without a flow of its own', async () => {
    for (const [ownFlow, browser] of [
      [false, NEW_BROWSER],
      [true, NEW_BROWSER],
      [false, OLD_BROWSER],
    ] as const) {
      const a = await account();
      const { code } = fragment(await open(a.jar, await doneOf(a)));
      expect(code).toMatch(/^[A-Za-z0-9]{32}$/);
      const other = await guest();
      if (ownFlow) await toProvider(other.jar, other.token, 'signIn');
      const res = await claim(code, other.jar, browser);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe('');
      expect(res.headers.getSetCookie()).toEqual([]);
    }
  });

  it("the provider's return is refused there: the login is not linked", async () => {
    const g = await guest();
    const back = await toProvider(g.jar, g.token, 'link');
    const other = await guest();
    const next = await open(other.jar, `${back}&code=c0de`);
    expect(new URL(next).searchParams.get('error')).toBe('state_mismatch');
    expect(fragment(await open(other.jar, next))).toEqual({ social: 'failed' });
    expect((await userOf(g.id))?.isAnonymous).toBe(true);
    const linked = await db.db.select().from(accounts).where(eq(accounts.userId, g.id));
    expect(linked).toEqual([]);
  });
});

it('in its own browser the flow ends as before, and its cookie goes with the claim', async () => {
  const a = await account();
  const g = await guest();
  const back = await toProvider(g.jar, g.token, 'signIn');
  const kept = g.jar.names().filter((n) => n.endsWith('social_flow'));
  expect(kept).toHaveLength(1);
  const end = fragment(await open(g.jar, await open(g.jar, `${back}&code=c0de`)));
  expect(end['social']).toBe('signedIn');
  const res = await claim(end['code'], g.jar);
  expect(res.status).toBe(200);
  g.jar.take(res);
  expect(g.jar.names().some((n) => n.endsWith('session_token'))).toBe(true);
  expect(g.jar.names()).not.toContain(kept[0]);
  const { token } = (await res.json()) as { token: string };
  const me = await auth.api.getSession({
    headers: new Headers({ authorization: `Bearer ${token}` }),
  });
  expect(me?.user.id).toBe(a.id);
  expect(await userOf(g.id)).toBeNull();
});
