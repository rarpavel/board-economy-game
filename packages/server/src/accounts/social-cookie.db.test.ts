/**
 * Spec §25 З331 on Postgres: on one address the guest's session cookie reaches the provider's callback, where Better
 * Auth's anonymous plugin merges the guest before `done` runs. A guest in a room is still not merged (D165, the rule
 * of social.db.test.ts); a guest not in a room is merged as before.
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
    holdsSeat: (id) => seated.has(id),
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

/** A guest signed in from the page on the server's address: the browser keeps its session cookie. */
async function cookieGuest(): Promise<{ id: string; token: string; jar: Jar }> {
  const res = await fetch(`${h.base}${AUTH_BASE_PATH}/sign-in/anonymous`, {
    method: 'POST',
    headers: { origin: WEB, 'content-type': 'application/json' },
    body: '{}',
  });
  const jar = new Jar();
  jar.take(res);
  expect(jar.names().some((n) => n.includes('session_token'))).toBe(true);
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { id: body.user.id, token: body.token, jar };
}

async function ticket(token: string, intent: 'link' | 'signIn'): Promise<string> {
  const res = await start(h.base, token, { provider: 'google', intent, popup: false });
  return ((await res.json()) as { ticket: string }).ticket;
}

async function googleAccount(): Promise<string> {
  const g = await cookieGuest();
  const sub = randomUUID();
  nextGoogle.sub = sub;
  await walk(h.base, await ticket(g.token, 'link'));
  return sub;
}

it('a guest in a room, its cookie at the callback: not merged, `inMatch`', async () => {
  const sub = await googleAccount();
  const g = await cookieGuest();
  const t = await ticket(g.token, 'signIn');
  seated.add(g.id);
  nextGoogle.sub = sub;
  const { done } = await walk(h.base, t, { jar: g.jar });
  expect(fragment(done?.headers.get('location') ?? null)).toEqual({ social: 'inMatch' });
  const [left] = await db.db.select().from(users).where(eq(users.id, g.id));
  expect(left?.isAnonymous).toBe(true);
  seated.delete(g.id);
});

it('a guest not in a room, its cookie at the callback: merged as before', async () => {
  const sub = await googleAccount();
  const g = await cookieGuest();
  nextGoogle.sub = sub;
  const { done } = await walk(h.base, await ticket(g.token, 'signIn'), { jar: g.jar });
  expect(fragment(done?.headers.get('location') ?? null)['social']).toBe('signedIn');
  expect(await db.db.select().from(users).where(eq(users.id, g.id))).toEqual([]);
});
