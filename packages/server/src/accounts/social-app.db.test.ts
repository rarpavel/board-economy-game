/** Google in the app shells on Postgres: a guest signs in to its account and is merged into it (D165), at the claim. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createAuth, type GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { accounts, sessions, users } from '../db/schema.ts';
import {
  appClaim,
  appReturn,
  appStart,
  mockGoogleTokenEndpoint,
  nextGoogle,
  signInGuest,
  startHarness,
  testSocialLogins,
  type Harness,
} from './social-harness.test-util.ts';

let db: DbHandle;
let auth: GameAuth;
let h: Harness;
const linked = vi.fn();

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
    onLinked: linked,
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
  linked.mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function comeBack(token: string, intent: 'link' | 'signIn'): Promise<string> {
  const res = await appStart(h.base, token, { provider: 'google', intent });
  const { url } = (await res.json()) as { url: string };
  return (await appReturn(h.base, url)).code;
}

it('a browser’s account signs in from a fresh app: merged at the claim, not before', async () => {
  const owner = await signInGuest(h.base);
  const link = await appClaim(h.base, owner.token, await comeBack(owner.token, 'link'));
  expect(await link.json()).toEqual({ result: 'linked' });
  expect(await db.db.select().from(accounts).where(eq(accounts.userId, owner.id))).toHaveLength(1);

  const g = await signInGuest(h.base);
  const sessionsOfOwner = () => db.db.select().from(sessions).where(eq(sessions.userId, owner.id));
  const before = (await sessionsOfOwner()).length;
  const code = await comeBack(g.token, 'signIn');
  expect(await db.db.select().from(users).where(eq(users.id, g.id))).toHaveLength(1);
  expect((await sessionsOfOwner()).length).toBe(before);

  const r = (await (await appClaim(h.base, g.token, code)).json()) as {
    result: string;
    token: string;
  };
  expect(r.result).toBe('signedIn');
  const me = await auth.api.getSession({
    headers: new Headers({ authorization: `Bearer ${r.token}` }),
  });
  expect(me?.user.id).toBe(owner.id);
  expect(await db.db.select().from(users).where(eq(users.id, g.id))).toEqual([]);
  expect(linked).toHaveBeenCalledWith(owner.id, { method: 'google', merged_guest: true });
});
