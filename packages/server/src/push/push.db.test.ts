/**
 * #120 on Postgres: subscription API (Zod, unique endpoint, cap, unsubscribe, switches), sending through a fake push
 * service (the day's limits, 404/410 and 5 failures delete, a failed send gives the day back), the guest merge and the
 * retention rule.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { pushLog, pushPrefs, pushSubscriptions, users } from '../db/schema.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import { RULES } from '../retention/rules.ts';
import { handlePush, MAX_SUBSCRIPTIONS } from './http.ts';
import { URGENT_PER_DAY } from './policy.ts';
import { MAX_FAILURES, sendPush, type PushPayload } from './push.ts';
import type { PushResult, PushTarget, PushTransport } from './transport.ts';

let h: DbHandle;
let server: Server;
let base = '';
let publicKey: string | null = 'BPublicKeyForTests';
const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const token = headers.get('authorization')?.replace(/^Bearer /, '');
      return token === undefined ? null : { user: { id: token } };
    },
  },
} as unknown as GameAuth;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  server = createServer((req, res) => {
    void handlePush({ auth, db: h.db, limits: null, publicKey }, req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(zone = 'Europe/Kyiv', anonymous = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: 'Оля',
    timeZone: zone,
    isAnonymous: anonymous,
  });
  return id;
}

const P256 = 'B'.padEnd(87, 'A');
const AUTH = 'a'.padEnd(22, 'b');
const endpoint = (): string => `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
const call = (token: string | null, method: string, path: string, body?: unknown) =>
  fetch(`${base}${path}`, {
    method,
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const subscribe = (token: string, ep: string) =>
  call(token, 'POST', '/api/push/subscriptions', {
    endpoint: ep,
    expirationTime: null,
    keys: { p256dh: P256, auth: AUTH },
  });
const subsOf = (userId: string) =>
  h.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));

/** A push service that answers per endpoint (default ok) and records what it got. */
class FakePush implements PushTransport {
  readonly sent: { endpoint: string; payload: PushPayload; urgent: boolean }[] = [];
  readonly answers = new Map<string, PushResult>();
  async send(t: PushTarget, payload: string, urgent: boolean): Promise<PushResult> {
    this.sent.push({ endpoint: t.endpoint, payload: JSON.parse(payload) as PushPayload, urgent });
    return this.answers.get(t.endpoint) ?? 'ok';
  }
}

const invite: PushPayload = { kind: 'friendInvite', nick: 'Марко', url: '/r/ABCD12' };
// 12:00 Kyiv, 05:00 New York.
const NOON_KYIV = new Date('2027-01-12T10:00:00Z');

describe('push subscriptions API (#120)', () => {
  it('key: 404 when push is off; routes need a session', async () => {
    expect(await (await call(null, 'GET', '/api/push/key')).json()).toEqual({
      publicKey: 'BPublicKeyForTests',
    });
    expect((await call(null, 'GET', '/api/push/prefs')).status).toBe(401);
    publicKey = null;
    try {
      expect((await call(null, 'GET', '/api/push/key')).status).toBe(404);
    } finally {
      publicKey = 'BPublicKeyForTests';
    }
  });

  it('subscribe validates, keeps one row per endpoint (moves to the new user) and at most 10 per user', async () => {
    const a = await user();
    const b = await user();
    const ep = endpoint();
    expect((await subscribe(a, ep)).status).toBe(204);
    expect((await subscribe(a, 'https://evil.example/push')).status).toBe(400);
    expect(
      (
        await call(a, 'POST', '/api/push/subscriptions', {
          endpoint: endpoint(),
          keys: { p256dh: 'short', auth: AUTH },
        })
      ).status,
    ).toBe(400);
    expect(await subsOf(a)).toHaveLength(1);
    // The same browser signs in as b: the row moves.
    expect((await subscribe(b, ep)).status).toBe(204);
    expect(await subsOf(a)).toHaveLength(0);
    expect(await subsOf(b)).toHaveLength(1);
    for (let i = 0; i < MAX_SUBSCRIPTIONS + 2; i++) await subscribe(a, endpoint());
    expect(await subsOf(a)).toHaveLength(MAX_SUBSCRIPTIONS);
  });

  it('unsubscribe one browser or all; switches default on and update in part', async () => {
    const a = await user();
    const [e1, e2, e3] = [endpoint(), endpoint(), endpoint()];
    for (const e of [e1, e2, e3]) await subscribe(a, e);
    expect((await call(a, 'DELETE', '/api/push/subscriptions', { endpoint: e1 })).status).toBe(204);
    expect((await subsOf(a)).map((s) => s.endpoint).sort()).toEqual([e2, e3].sort());
    expect(await (await call(a, 'GET', '/api/push/prefs')).json()).toEqual({
      friends: true,
      weekly: true,
      yourTurn: true,
      subscribed: true,
    });
    const put = await call(a, 'PUT', '/api/push/prefs', { weekly: false });
    expect(await put.json()).toEqual({
      friends: true,
      weekly: false,
      yourTurn: true,
      subscribed: true,
    });
    expect((await call(a, 'PUT', '/api/push/prefs', {})).status).toBe(400);
    expect((await call(a, 'PUT', '/api/push/prefs', { sound: true })).status).toBe(400);
    expect((await call(a, 'DELETE', '/api/push/subscriptions', { all: true })).status).toBe(204);
    expect(
      ((await (await call(a, 'GET', '/api/push/prefs')).json()) as { subscribed: boolean })
        .subscribed,
    ).toBe(false);
  });
});

describe('sending (#120 decisions 4–5)', () => {
  it('friends’ pushes go to every browser, up to 5 a local day; the weekly summary does not count (З560)', async () => {
    const a = await user();
    const [e1, e2] = [endpoint(), endpoint()];
    await subscribe(a, e1);
    await subscribe(a, e2);
    const push = new FakePush();
    expect(await sendPush(h.db, push, a, invite, NOON_KYIV)).toEqual({ kind: 'sent', browsers: 2 });
    expect(push.sent.map((s) => s.endpoint).sort()).toEqual([e1, e2].sort());
    expect(push.sent[0]).toMatchObject({ payload: invite, urgent: true });
    await h.db.insert(pushLog).values({ userId: a, kind: 'weekly', sentAt: NOON_KYIV });
    const later = (hours: number): Date => new Date(NOON_KYIV.getTime() + hours * 3_600_000);
    const rematch: PushPayload = { ...invite, kind: 'rematch' };
    for (let i = 1; i < URGENT_PER_DAY; i++)
      expect(await sendPush(h.db, push, a, i % 2 === 0 ? invite : rematch, later(i))).toEqual({
        kind: 'sent',
        browsers: 2,
      });
    expect(await sendPush(h.db, push, a, rematch, later(URGENT_PER_DAY))).toEqual({
      kind: 'drop',
      reason: 'daily',
    });
    // The next local day (00:30 Kyiv is quiet, so 09:30 Kyiv).
    expect(await sendPush(h.db, push, a, invite, new Date('2027-01-13T07:30:00Z'))).toEqual({
      kind: 'sent',
      browsers: 2,
    });
    expect(await h.db.select().from(pushLog).where(eq(pushLog.userId, a))).toHaveLength(
      URGENT_PER_DAY + 2,
    );
  });

  it('quiet hours in the user’s zone; switches off and no browser = nothing', async () => {
    const ny = await user('America/New_York');
    await subscribe(ny, endpoint());
    const push = new FakePush();
    expect(await sendPush(h.db, push, ny, invite, NOON_KYIV)).toEqual({
      kind: 'drop',
      reason: 'quiet',
    });
    expect(
      await sendPush(h.db, push, ny, { kind: 'weekly', nick: null, url: '/league' }, NOON_KYIV),
    ).toEqual({ kind: 'later', at: new Date('2027-01-12T14:00:00Z') });
    const off = await user();
    await subscribe(off, endpoint());
    await h.db.insert(pushPrefs).values({ userId: off, friends: false });
    expect(await sendPush(h.db, push, off, invite, NOON_KYIV)).toEqual({ kind: 'none' });
    expect(await sendPush(h.db, push, await user(), invite, NOON_KYIV)).toEqual({ kind: 'none' });
    expect(push.sent).toHaveLength(0);
  });

  it('410 deletes the browser; 5 failures in a row delete it; when none takes it the day stays unused', async () => {
    const a = await user();
    const [gone, flaky] = [endpoint(), endpoint()];
    await subscribe(a, gone);
    await subscribe(a, flaky);
    const push = new FakePush();
    push.answers.set(gone, 'gone');
    push.answers.set(flaky, 'failed');
    expect(await sendPush(h.db, push, a, invite, NOON_KYIV)).toEqual({ kind: 'failed' });
    expect((await subsOf(a)).map((s) => [s.endpoint, s.failures])).toEqual([[flaky, 1]]);
    expect(await h.db.select().from(pushLog).where(eq(pushLog.userId, a))).toHaveLength(0);
    for (let i = 1; i < MAX_FAILURES; i++) await sendPush(h.db, push, a, invite, NOON_KYIV);
    expect(await subsOf(a)).toHaveLength(0);
  });

  it('two pushes at once with one left for the day: only one goes', async () => {
    const a = await user();
    await subscribe(a, endpoint());
    const used = Array.from({ length: URGENT_PER_DAY - 1 }, () => ({
      userId: a,
      kind: 'friendInvite' as const,
      sentAt: NOON_KYIV,
    }));
    await h.db.insert(pushLog).values(used);
    const push = new FakePush();
    const both = await Promise.all([
      sendPush(h.db, push, a, invite, NOON_KYIV),
      sendPush(h.db, push, a, { ...invite, kind: 'rematch' }, NOON_KYIV),
    ]);
    expect(both.filter((r) => r.kind === 'sent')).toHaveLength(1);
    expect(push.sent).toHaveLength(1);
  });
});

describe('push data lifecycle', () => {
  it('a merged guest’s browsers and day’s pushes go to the account; the account keeps its switches', async () => {
    const guest = await user('Europe/Kyiv', true);
    const account = await user();
    const ep = endpoint();
    await subscribe(guest, ep);
    await h.db.insert(pushPrefs).values({ userId: account, weekly: false });
    await h.db.insert(pushPrefs).values({ userId: guest, weekly: true, friends: false });
    // The guest has «Друзі» off; the weekly summary goes.
    await sendPush(
      h.db,
      new FakePush(),
      guest,
      { kind: 'weekly', nick: null, url: '/league' },
      NOON_KYIV,
    );
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect((await subsOf(account)).map((s) => s.endpoint)).toEqual([ep]);
    expect(await h.db.select().from(pushLog).where(eq(pushLog.userId, account))).toHaveLength(1);
    const [prefs] = await h.db.select().from(pushPrefs).where(eq(pushPrefs.userId, account));
    // Off on either side stays off.
    expect(prefs).toMatchObject({ weekly: false, friends: false, yourTurn: true });
  });

  it('a deleted user’s subscriptions, switches and log go with the user', async () => {
    const a = await user();
    await subscribe(a, endpoint());
    await h.db.insert(pushPrefs).values({ userId: a, weekly: false });
    await sendPush(h.db, new FakePush(), a, invite, NOON_KYIV);
    await h.db.transaction((tx) => deleteUsersIn(tx, [a]));
    expect(await subsOf(a)).toHaveLength(0);
    expect(await h.db.select().from(pushPrefs).where(eq(pushPrefs.userId, a))).toHaveLength(0);
    expect(await h.db.select().from(pushLog).where(eq(pushLog.userId, a))).toHaveLength(0);
  });

  it('retention: push log rows go after 30 days', async () => {
    const a = await user();
    const now = new Date('2027-06-01T12:00:00Z');
    await h.db.insert(pushLog).values([
      { userId: a, kind: 'weekly', sentAt: new Date('2027-04-30T12:00:00Z') },
      { userId: a, kind: 'weekly', sentAt: new Date('2027-05-20T12:00:00Z') },
    ]);
    const rule = RULES.find((r) => r.name === 'oldPushLog');
    if (rule === undefined) throw new Error('no rule');
    expect(await rule.count(h.db, now)).toBeGreaterThanOrEqual(1);
    await rule.deleteBatch(h.db, now, 1000);
    const left = await h.db.select().from(pushLog).where(eq(pushLog.userId, a));
    expect(left.map((r) => r.sentAt.toISOString())).toEqual(['2027-05-20T12:00:00.000Z']);
  });
});
