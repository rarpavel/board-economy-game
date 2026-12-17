/**
 * #109 part 2 on Postgres: a guest links a new login and becomes the account (same id); a guest signs in with a
 * login that has an account and is merged into it (D165); same-email sign-in never links (D88); an account is never
 * merged. OAuth is mocked by id tokens (the provider's `verifyIdToken` and `getUserInfo`), email codes are captured.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from '../auth/auth.ts';
import type { GoogleProfile } from 'better-auth/social-providers';
import type { EmailSender, SocialLogins } from '../auth/logins.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import {
  accounts,
  matchSeats,
  matches,
  sessions,
  userLedger,
  userProgress,
  users,
} from '../db/schema.ts';
import { mergeGuestInto } from './merge.ts';

let h: DbHandle;
let auth: GameAuth;
/** Guests the test puts «in a room» (#109: no merge while a guest holds a seat). */
const seated = new Set<string>();
const mail: { to: string; otp: string; kind: string }[] = [];

/** The mocked Google id token is the profile as JSON; any token verifies. */
const google = (sub: string, email: string): string => JSON.stringify({ sub, email });

const socialLogins: SocialLogins = {
  google: {
    clientId: 'test-google',
    clientSecret: 'test-google-secret',
    disableSignUp: true,
    verifyIdToken: () => Promise.resolve(true),
    getUserInfo: (tokens) => {
      const p = JSON.parse(tokens.idToken ?? '{}') as { sub: string; email: string };
      return Promise.resolve({
        user: { name: 'Google Name', email: p.email, emailVerified: true },
        data: { ...p, email_verified: true } as unknown as GoogleProfile,
      });
    },
  },
};

const sender: EmailSender = (to, otp, kind) => {
  mail.push({ to, otp, kind });
  return Promise.resolve();
};

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: h.db,
    webOrigin: null,
    rateLimit: false,
    socialLogins,
    emailSender: sender,
    holdsSeat: (id) => seated.has(id),
  });
});
afterAll(async () => {
  await h.close();
});

const post = (path: string, body: unknown, token?: string): Promise<Response> =>
  auth.handler(
    new Request(`http://localhost/api/auth${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    }),
  );

async function guest(): Promise<{ id: string; token: string; nick: string }> {
  const res = await post('/sign-in/anonymous', {});
  expect(res.status).toBe(200);
  const body = (await res.json()) as { token: string; user: { id: string; nick: string } };
  return { id: body.user.id, token: body.token, nick: body.user.nick };
}

async function row(id: string) {
  const [u] = await h.db.select().from(users).where(eq(users.id, id));
  return u;
}

async function seat(userId: string): Promise<string> {
  const id = randomUUID();
  await h.db.insert(matches).values({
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
  await h.db.insert(matchSeats).values({ matchId: id, seat: 0, userId });
  return id;
}

/** A guest that linked Google: an account whose only login is that Google id. */
async function googleAccount(email: string): Promise<{ id: string; sub: string; nick: string }> {
  const g = await guest();
  const sub = randomUUID();
  const res = await post(
    '/link-social',
    { provider: 'google', idToken: { token: google(sub, email) } },
    g.token,
  );
  expect(res.status).toBe(200);
  return { id: g.id, sub, nick: g.nick };
}

describe('guest links a new login', () => {
  it('Google: same user id, no longer anonymous, nick and seats unchanged', async () => {
    const g = await guest();
    const match = await seat(g.id);
    const res = await post(
      '/link-social',
      {
        provider: 'google',
        idToken: { token: google(randomUUID(), `${randomUUID()}@gmail.test`) },
      },
      g.token,
    );
    expect(res.status).toBe(200);
    const u = await row(g.id);
    expect(u?.isAnonymous).toBe(false);
    expect(u?.linkedAt).toBeInstanceOf(Date);
    expect(u?.nick).toBe(g.nick);
    expect(u?.name).toBe(g.nick);
    expect(
      (await h.db.select().from(accounts).where(eq(accounts.userId, g.id)))[0]?.providerId,
    ).toBe('google');
    const [s] = await h.db.select().from(matchSeats).where(eq(matchSeats.matchId, match));
    expect(s?.userId).toBe(g.id);
    // The guest's token still works: it is the account's session now.
    const me = await auth.api.getSession({
      headers: new Headers({ authorization: `Bearer ${g.token}` }),
    });
    expect(me?.user.id).toBe(g.id);
  });

  it('a Google login that belongs to another account is not linked again', async () => {
    const owner = await googleAccount(`${randomUUID()}@gmail.test`);
    const g = await guest();
    const res = await post(
      '/link-social',
      { provider: 'google', idToken: { token: google(owner.sub, 'x@gmail.test') } },
      g.token,
    );
    expect(res.status).toBe(409);
    expect((await row(g.id))?.isAnonymous).toBe(true);
  });
});

describe('guest signs in with a login that has an account (merge, D165)', () => {
  it('Google: seats repointed, XP added once, account keeps nick and zone, guest gone, counter +1', async () => {
    const account = await googleAccount(`${randomUUID()}@gmail.test`);
    await h.db
      .update(users)
      .set({ timeZone: 'Europe/Warsaw', finishedMatches: 2 })
      .where(eq(users.id, account.id));
    await h.db.insert(userProgress).values({ userId: account.id, xpTotal: 100 });
    const g = await guest();
    const minor = new Date(Date.UTC(new Date().getUTCFullYear() + 3, 0, 1));
    await h.db
      .update(users)
      .set({ finishedMatches: 1, minorUntil: minor })
      .where(eq(users.id, g.id));
    await h.db.insert(userProgress).values({ userId: g.id, xpTotal: 250 });
    const match = await seat(g.id);
    await h.db.insert(userLedger).values([
      { userId: account.id, concept: 'L01', shown: 3, done: false },
      { userId: account.id, concept: 'L02', shown: 1, done: true },
      { userId: g.id, concept: 'L01', shown: 1, done: true },
      { userId: g.id, concept: 'L03', shown: 2, done: false },
    ]);

    const res = await post(
      '/sign-in/social',
      { provider: 'google', idToken: { token: google(account.sub, 'whatever@gmail.test') } },
      g.token,
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { user: { id: string } }).user.id).toBe(account.id);

    expect(await row(g.id)).toBeUndefined();
    expect(await h.db.select().from(sessions).where(eq(sessions.userId, g.id))).toEqual([]);
    const [s] = await h.db.select().from(matchSeats).where(eq(matchSeats.matchId, match));
    expect(s?.userId).toBe(account.id);
    const a = await row(account.id);
    expect(a?.nick).toBe(account.nick);
    expect(a?.timeZone).toBe('Europe/Warsaw');
    expect(a?.finishedMatches).toBe(3);
    expect(a?.minorUntil?.getTime()).toBe(minor.getTime());
    expect(a?.guestMerges).toBe(1);
    const [p] = await h.db.select().from(userProgress).where(eq(userProgress.userId, account.id));
    expect(p?.xpTotal).toBe(350);
    const ledger = await h.db.select().from(userLedger).where(eq(userLedger.userId, account.id));
    expect(
      ledger
        .map((r) => [r.concept, r.shown, r.done])
        .sort((x, y) => String(x[0]).localeCompare(String(y[0]))),
    ).toEqual([
      ['L01', 3, true],
      ['L02', 1, true],
      ['L03', 2, false],
    ]);

    // A second guest merged into the same account brings its seats, not its XP.
    const g2 = await guest();
    await h.db.insert(userProgress).values({ userId: g2.id, xpTotal: 500 });
    const res2 = await post(
      '/sign-in/social',
      { provider: 'google', idToken: { token: google(account.sub, 'whatever@gmail.test') } },
      g2.token,
    );
    expect(res2.status).toBe(200);
    expect(await row(g2.id)).toBeUndefined();
    expect((await row(account.id))?.guestMerges).toBe(2);
    const [p2] = await h.db.select().from(userProgress).where(eq(userProgress.userId, account.id));
    expect(p2?.xpTotal).toBe(350);
  });

  it('email: a sign-in code to an existing account merges the guest', async () => {
    const email = `${randomUUID()}@mail.test`;
    const owner = await guest();
    await h.db
      .update(users)
      .set({ email, emailVerified: true, isAnonymous: false })
      .where(eq(users.id, owner.id));
    const g = await guest();
    const match = await seat(g.id);
    mail.length = 0;
    expect(
      (await post('/email-otp/send-verification-otp', { email, type: 'sign-in' }, g.token)).status,
    ).toBe(200);
    const code = mail.find((m) => m.to === email)?.otp;
    expect(code).toMatch(/^\d{6}$/);
    const res = await post('/sign-in/email-otp', { email, otp: code }, g.token);
    expect(res.status).toBe(200);
    expect(await row(g.id)).toBeUndefined();
    const [s] = await h.db.select().from(matchSeats).where(eq(matchSeats.matchId, match));
    expect(s?.userId).toBe(owner.id);
  });
});

describe('never linked implicitly, never merged from an account', () => {
  it('Google whose email equals an email account (no session): account_not_linked, no new user', async () => {
    const email = `${randomUUID()}@mail.test`;
    const owner = await guest();
    await h.db
      .update(users)
      .set({ email, emailVerified: true, isAnonymous: false })
      .where(eq(users.id, owner.id));
    const before = (await h.db.select({ id: users.id }).from(users)).length;
    const res = await post('/sign-in/social', {
      provider: 'google',
      idToken: { token: google(randomUUID(), email) },
    });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { message: string }).message).toBe('account not linked');
    expect(await h.db.select().from(accounts).where(eq(accounts.userId, owner.id))).toEqual([]);
    expect((await h.db.select({ id: users.id }).from(users)).length).toBe(before);
  });

  it('a new Google login without a session does not create an account (sign-up is off)', async () => {
    const before = (await h.db.select({ id: users.id }).from(users)).length;
    const res = await post('/sign-in/social', {
      provider: 'google',
      idToken: { token: google(randomUUID(), `${randomUUID()}@gmail.test`) },
    });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { message: string }).message).toBe('signup disabled');
    expect((await h.db.select({ id: users.id }).from(users)).length).toBe(before);
  });

  it('an account session signing in to another account is not merged', async () => {
    const a = await googleAccount(`${randomUUID()}@gmail.test`);
    const b = await googleAccount(`${randomUUID()}@gmail.test`);
    const [sessionOfA] = await h.db.select().from(sessions).where(eq(sessions.userId, a.id));
    const res = await post(
      '/sign-in/social',
      { provider: 'google', idToken: { token: google(b.sub, 'b@gmail.test') } },
      sessionOfA?.token,
    );
    expect(res.status).toBe(200);
    expect(await row(a.id)).toBeDefined();
    expect((await row(b.id))?.guestMerges).toBe(0);
  });

  it('mergeGuestInto refuses account → account and guest → guest', async () => {
    const a = await googleAccount(`${randomUUID()}@gmail.test`);
    const b = await googleAccount(`${randomUUID()}@gmail.test`);
    const g1 = await guest();
    const g2 = await guest();
    expect(await mergeGuestInto(h.db, a.id, b.id)).toBe('notGuest');
    expect(await mergeGuestInto(h.db, g1.id, g2.id)).toBe('notAccount');
    expect(await mergeGuestInto(h.db, g1.id, g1.id)).toBe('same');
    expect(await mergeGuestInto(h.db, g1.id, randomUUID())).toBe('missing');
    expect(await row(g1.id)).toBeDefined();
  });

  it('a guest in a room is not merged (409 inMatch) and stays as it is', async () => {
    const account = await googleAccount(`${randomUUID()}@gmail.test`);
    const g = await guest();
    seated.add(g.id);
    const res = await post(
      '/sign-in/social',
      { provider: 'google', idToken: { token: google(account.sub, 'x@gmail.test') } },
      g.token,
    );
    expect(res.status).toBe(409);
    expect(((await res.json()) as { message: string }).message).toBe('inMatch');
    expect((await row(g.id))?.isAnonymous).toBe(true);
    seated.delete(g.id);
  });

  it('an account waiting for its deletion takes no guest', async () => {
    const account = await googleAccount(`${randomUUID()}@gmail.test`);
    await h.db
      .update(users)
      .set({ deletionAt: new Date(Date.now() + 86_400_000) })
      .where(eq(users.id, account.id));
    const g = await guest();
    expect(await mergeGuestInto(h.db, g.id, account.id)).toBe('deleting');
    expect(await row(g.id)).toBeDefined();
  });
});
