/**
 * #109 part 2: the auth config (decision 1) and linking an email address to a guest over HTTP (decision 2). The merge
 * itself needs Postgres (link.db.test.ts).
 */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from '../auth/auth.ts';
import { devEmailSender, socialLoginsFromEnv, type EmailSender } from '../auth/logins.ts';
import { MatchRoom } from '../match-room.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { createGameServer } from '../server.ts';
import { LINK_EMAIL_PATH, LINK_EMAIL_VERIFY_PATH } from './link-email.ts';

const PORT = 13_000 + (process.pid % 1000);
const ROOT = `http://127.0.0.1:${PORT}`;
const IP_HEADER = 'x-test-client-ip';
const SECRET = 'test-secret-0123456789-abcdefghijklmnop';

let server: Server;
let auth: GameAuth;
let n = 0;
const mail: { to: string; otp: string; kind: string }[] = [];
const sender: EmailSender = (to, otp, kind) => {
  mail.push({ to, otp, kind });
  return Promise.resolve();
};
const codeFor = (to: string): string => {
  const m = mail.filter((x) => x.to === to).at(-1);
  if (m === undefined) throw new Error(`no mail to ${to}`);
  return m.otp;
};

async function signIn(): Promise<{ token: string; userId: string }> {
  const res = await fetch(`${ROOT}${AUTH_BASE_PATH}/sign-in/anonymous`, {
    method: 'POST',
    headers: { [IP_HEADER]: `203.0.113.${++n}`, 'content-type': 'application/json' },
    body: '{}',
  });
  expect(res.status).toBe(200);
  const json = (await res.json()) as { token: string; user: { id: string } };
  return { token: json.token, userId: json.user.id };
}

const call = (
  path: string,
  token: string | null,
  body: unknown,
  ip = '198.51.100.7',
): Promise<Response> =>
  fetch(`${ROOT}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [IP_HEADER]: ip,
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });

async function user(id: string): Promise<Record<string, unknown> | null> {
  const ctx = await auth.$context;
  return (await ctx.internalAdapter.findUserById(id)) as Record<string, unknown> | null;
}

let address = 0;
const fresh = (): string => `player${++address}.${process.pid}@mail.test`;

beforeAll(async () => {
  const limits = new MemoryRateLimitStore();
  auth = createAuth({ secret: SECRET, db: null, webOrigin: null, limits, emailSender: sender });
  MatchRoom.auth = auth;
  server = createGameServer({
    auth,
    webOrigin: null,
    ipPolicy: { header: IP_HEADER },
    limits,
    emailLogin: true,
  });
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.auth = null;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

describe('auth config (decision 1)', () => {
  it('plugins anonymous, bearer, emailOTP; no implicit linking, together with allowDifferentEmails', () => {
    const a = createAuth({
      secret: SECRET,
      db: null,
      webOrigin: null,
      emailSender: sender,
      socialLogins: socialLoginsFromEnv({
        GOOGLE_CLIENT_ID: 'g',
        GOOGLE_CLIENT_SECRET: 'gs',
        APPLE_CLIENT_ID: 'a',
        APPLE_CLIENT_SECRET: 'as',
        DISCORD_CLIENT_ID: 'd',
        DISCORD_CLIENT_SECRET: 'ds',
      }),
    });
    expect(a.options.plugins.map((p) => p.id)).toEqual(['anonymous', 'bearer', 'email-otp']);
    expect(Object.keys(a.options.socialProviders)).toEqual(['google', 'apple', 'discord']);
    const linking = a.options.account.accountLinking;
    expect(linking.disableImplicitLinking).toBe(true);
    expect(linking.allowDifferentEmails).toBe(true);
    expect(linking.trustedProviders).toEqual([]);
  });

  it('a provider needs both keys, and sign-up through it is off', () => {
    const logins = socialLoginsFromEnv({
      GOOGLE_CLIENT_ID: 'g',
      DISCORD_CLIENT_ID: 'd',
      DISCORD_CLIENT_SECRET: ' ',
    });
    expect(logins).toEqual({});
    const google = socialLoginsFromEnv({
      GOOGLE_CLIENT_ID: 'g',
      GOOGLE_CLIENT_SECRET: 'gs',
    }).google;
    expect(google?.disableSignUp).toBe(true);
  });

  it('without a sender the email routes do not exist; other code kinds never do', async () => {
    const quiet = createAuth({ secret: SECRET, db: null, webOrigin: null, rateLimit: false });
    const send = (a: GameAuth, type: string): Promise<Response> =>
      a.handler(
        new Request(`http://localhost${AUTH_BASE_PATH}/email-otp/send-verification-otp`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'a@mail.test', type }),
        }),
      );
    expect((await send(quiet, 'sign-in')).status).toBe(404);
    expect((await send(auth, 'forget-password')).status).toBe(404);
    expect((await send(auth, 'email-verification')).status).toBe(404);
    const change = await auth.handler(
      new Request(`http://localhost${AUTH_BASE_PATH}/email-otp/change-email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ newEmail: 'a@mail.test', otp: '123456' }),
      }),
    );
    expect(change.status).toBe(404);
  });

  it('the dev sender writes the code to the log', async () => {
    const lines: string[] = [];
    await devEmailSender((l) => lines.push(l))('a@mail.test', '123456', 'sign-in');
    expect(lines).toEqual(['email code for a@mail.test (sign-in): 123456']);
  });
});

describe('link an email address (decision 2)', () => {
  it('a free address: the guest becomes the account with the same id', async () => {
    const g = await signIn();
    const email = fresh();
    expect((await call(LINK_EMAIL_PATH, g.token, { email })).status).toBe(200);
    expect(mail.at(-1)).toMatchObject({ to: email, kind: 'change-email' });
    const wrong = await call(LINK_EMAIL_VERIFY_PATH, g.token, { email, otp: '000000' });
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual({ error: 'invalidOtp' });
    const res = await call(LINK_EMAIL_VERIFY_PATH, g.token, { email, otp: codeFor(email) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ result: 'linked' });
    const u = await user(g.userId);
    expect(u?.['email']).toBe(email);
    expect(u?.['emailVerified']).toBe(true);
    expect(u?.['isAnonymous']).toBe(false);
    expect(u?.['linkedAt']).toBeInstanceOf(Date);
  });

  it('an address with an account: a sign-in code, «accountExists», then the sign-in with it', async () => {
    const owner = await signIn();
    const email = fresh();
    await call(LINK_EMAIL_PATH, owner.token, { email });
    await call(LINK_EMAIL_VERIFY_PATH, owner.token, { email, otp: codeFor(email) });

    const g = await signIn();
    const start = await call(LINK_EMAIL_PATH, g.token, { email });
    expect(start.status).toBe(200);
    expect(await start.json()).toEqual({ sent: true });
    expect(mail.at(-1)).toMatchObject({ to: email, kind: 'sign-in' });
    const otp = codeFor(email);
    const res = await call(LINK_EMAIL_VERIFY_PATH, g.token, { email, otp });
    expect(await res.json()).toEqual({ result: 'accountExists' });
    // The check did not use the code up: «Продовжити» signs in with it.
    const signIn2 = await call(`${AUTH_BASE_PATH}/sign-in/email-otp`, g.token, { email, otp });
    expect(signIn2.status).toBe(200);
    expect(((await signIn2.json()) as { user: { id: string } }).user.id).toBe(owner.userId);
  });

  it('refuses an account, a missing session and a bad body', async () => {
    const g = await signIn();
    const email = fresh();
    await call(LINK_EMAIL_PATH, g.token, { email });
    await call(LINK_EMAIL_VERIFY_PATH, g.token, { email, otp: codeFor(email) });
    const again = await call(LINK_EMAIL_PATH, g.token, { email: fresh() });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'notGuest' });
    expect((await call(LINK_EMAIL_PATH, null, { email: fresh() })).status).toBe(401);
    const other = await signIn();
    expect((await call(LINK_EMAIL_PATH, other.token, { email: 'not an address' })).status).toBe(
      400,
    );
    expect(
      (await call(LINK_EMAIL_VERIFY_PATH, other.token, { email: fresh(), otp: '12' })).status,
    ).toBe(400);
  });

  it('5 codes an hour per address, 20 per IP', async () => {
    const g = await signIn();
    const email = fresh();
    for (let i = 0; i < 5; i++)
      expect((await call(LINK_EMAIL_PATH, g.token, { email }, '198.51.100.20')).status).toBe(200);
    expect((await call(LINK_EMAIL_PATH, g.token, { email }, '198.51.100.21')).status).toBe(429);
    const ip = '198.51.100.30';
    for (let i = 0; i < 20; i++)
      expect((await call(LINK_EMAIL_PATH, g.token, { email: fresh() }, ip)).status).toBe(200);
    expect((await call(LINK_EMAIL_PATH, g.token, { email: fresh() }, ip)).status).toBe(429);
  });
});
