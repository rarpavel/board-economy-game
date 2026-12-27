/**
 * #109 decision 8 (spec §25 З491): `account_linked` once per link or merge, with the method and nothing else; written
 * only for a player who agreed to the statistics.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PgAnalytics, setConsent } from '../analytics/analytics.ts';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { analyticsEvents } from '../db/schema.ts';
import { handleLinkEmailVerify, handleLinkEmail, LINK_EMAIL_PATH } from './link-email.ts';
import { mergeMethodOf } from './linked.ts';
import {
  fragment,
  Jar,
  mockGoogleTokenEndpoint,
  nextGoogle,
  signInGuest,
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
let mailServer: Server;
let mailBase = '';
let analytics: PgAnalytics;
const codes = new Map<string, string>();
let linked: { userId: string; props: unknown }[] = [];
let written: Promise<void>[] = [];

beforeAll(async () => {
  db = connect(databaseUrl());
  await migrateDb(db.db);
  analytics = new PgAnalytics(db.db, 'k'.repeat(32));
  const onLinked: Parameters<typeof handleLinkEmailVerify>[4] = (userId, props) => {
    linked.push({ userId, props });
    written.push(analytics.track(userId, 'account_linked', props));
  };
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: db.db,
    webOrigin: null,
    rateLimit: false,
    socialLogins: testSocialLogins,
    emailSender: (to, otp) => {
      codes.set(to, otp);
      return Promise.resolve();
    },
    onLinked,
  });
  h = await startHarness(auth, {
    db: db.db,
    webOrigin: null,
    baseURL: null,
    providers: ['google'],
    holdsSeat: () => false,
    onLinked,
  });
  mailServer = createServer((req, res) => {
    if (req.url === LINK_EMAIL_PATH) void handleLinkEmail(auth, null, true, req, res);
    else void handleLinkEmailVerify(auth, true, req, res, onLinked);
  });
  await new Promise<void>((r) => mailServer.listen(0, '127.0.0.1', r));
  mailBase = `http://127.0.0.1:${(mailServer.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => mailServer.close(r));
  await h.close();
  await db.close();
});
beforeEach(() => {
  mockGoogleTokenEndpoint();
  nextGoogle.sub = randomUUID();
  nextGoogle.email = `${randomUUID()}@gmail.test`;
  linked = [];
  written = [];
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function google(token: string, intent: 'link' | 'signIn'): Promise<string | undefined> {
  const res = await start(h.base, token, { provider: 'google', intent, popup: false });
  const { ticket } = (await res.json()) as { ticket: string };
  const { done } = await walk(h.base, ticket);
  return fragment(done?.headers.get('location') ?? null)['social'];
}

const post = (url: string, token: string, body: unknown): Promise<Response> =>
  fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const rowsOf = async (userId: string): Promise<unknown[]> => {
  await Promise.all(written);
  const rows = await db.db
    .select()
    .from(analyticsEvents)
    .where(eq(analyticsEvents.userPid, analytics.pid(userId)));
  return rows.map((r) => ({ name: r.name, props: r.props }));
};

describe('account_linked', () => {
  it('a new Google login: once, not a merge; a guest signing in with it later: once, a merge', async () => {
    const a = await signInGuest(h.base);
    await setConsent(db.db, a.id, true, new Date());
    const { sub } = nextGoogle;
    expect(await google(a.token, 'link')).toBe('linked');
    expect(linked).toEqual([{ userId: a.id, props: { method: 'google', merged_guest: false } }]);
    expect(await rowsOf(a.id)).toEqual([
      { name: 'account_linked', props: { method: 'google', merged_guest: false } },
    ]);

    linked = [];
    nextGoogle.sub = sub;
    const g = await signInGuest(h.base);
    expect(await google(g.token, 'signIn')).toBe('signedIn');
    expect(linked).toEqual([{ userId: a.id, props: { method: 'google', merged_guest: true } }]);
  });

  it('on one address (З331) the guest cookie merges at the callback: still once', async () => {
    const a = await signInGuest(h.base);
    const { sub } = nextGoogle;
    expect(await google(a.token, 'link')).toBe('linked');
    linked = [];
    nextGoogle.sub = sub;
    const signIn = await fetch(`${h.base}${AUTH_BASE_PATH}/sign-in/anonymous`, {
      method: 'POST',
      headers: { origin: WEB, 'content-type': 'application/json' },
      body: '{}',
    });
    const jar = new Jar();
    jar.take(signIn);
    const { token } = (await signIn.json()) as { token: string };
    const res = await start(h.base, token, { provider: 'google', intent: 'signIn', popup: false });
    const { ticket } = (await res.json()) as { ticket: string };
    const { done } = await walk(h.base, ticket, { jar });
    expect(fragment(done?.headers.get('location') ?? null)['social']).toBe('signedIn');
    expect(linked).toEqual([{ userId: a.id, props: { method: 'google', merged_guest: true } }]);
  });

  it('a login that is already another account, on «link»: nothing', async () => {
    const a = await signInGuest(h.base);
    const { sub } = nextGoogle;
    expect(await google(a.token, 'link')).toBe('linked');
    linked = [];
    nextGoogle.sub = sub;
    const g = await signInGuest(h.base);
    expect(await google(g.token, 'link')).toBe('exists');
    expect(linked).toEqual([]);
  });

  it('an email address: the link, then the merge by code; no address in the event', async () => {
    const email = `${randomUUID()}@mail.test`;
    const a = await signInGuest(h.base);
    await post(`${mailBase}${LINK_EMAIL_PATH}`, a.token, { email });
    const bad = await post(`${mailBase}/verify`, a.token, { email, otp: '000000' });
    expect(bad.status).toBe(400);
    expect(linked).toEqual([]);
    const res = await post(`${mailBase}/verify`, a.token, { email, otp: codes.get(email) });
    expect(await res.json()).toEqual({ result: 'linked' });
    expect(linked).toEqual([{ userId: a.id, props: { method: 'email', merged_guest: false } }]);

    linked = [];
    const g = await signInGuest(h.base);
    await post(`${mailBase}${LINK_EMAIL_PATH}`, g.token, { email });
    const signIn = await post(`${h.base}/api/auth/sign-in/email-otp`, g.token, {
      email,
      otp: codes.get(email),
    });
    expect(signIn.status).toBe(200);
    expect(linked).toEqual([{ userId: a.id, props: { method: 'email', merged_guest: true } }]);
  });

  it('without consent nothing is written', async () => {
    const a = await signInGuest(h.base);
    expect(await google(a.token, 'link')).toBe('linked');
    expect(linked).toHaveLength(1);
    expect(await rowsOf(a.id)).toEqual([]);
  });

  it('names the login of a merge by its route', () => {
    expect(mergeMethodOf('/sign-in/email-otp', undefined)).toBe('email');
    expect(mergeMethodOf('/callback/:id', { id: 'google' })).toBe('google');
    expect(mergeMethodOf('/sign-in/social', undefined, { provider: 'discord' })).toBe('discord');
    expect(mergeMethodOf('/callback/:id', { id: 'x' })).toBeNull();
  });
});
