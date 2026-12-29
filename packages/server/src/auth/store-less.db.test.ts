/** З821 on Postgres: a Google link and later sign-ins write no provider token, and the code counter holds no email. */
import { randomUUID } from 'node:crypto';
import type { GoogleProfile } from 'better-auth/social-providers';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { PgRateLimitStore } from '../db/rate-limit-store.ts';
import { accounts, rateLimits } from '../db/schema.ts';
import { createAuth, OTP_LIMITS, otpEmailKey, otpLimit, type GameAuth } from './auth.ts';

const SECRET = 'test-secret-0123456789-abcdefghijklmnop';
let h: DbHandle;
let auth: GameAuth;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  auth = createAuth({
    secret: SECRET,
    db: h.db,
    webOrigin: null,
    rateLimit: false,
    socialLogins: {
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
    },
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

it('Google: link, sign in and link again all work and leave no token', async () => {
  const guest = (await (await post('/sign-in/anonymous', {})).json()) as {
    token: string;
    user: { id: string };
  };
  const sub = randomUUID();
  const body = {
    provider: 'google',
    idToken: {
      token: JSON.stringify({ sub, email: `${sub}@gmail.test` }),
      accessToken: 'secret-at',
      refreshToken: 'secret-rt',
    },
  };
  const login = async () => {
    const [a] = await h.db.select().from(accounts).where(eq(accounts.userId, guest.user.id));
    return a;
  };
  const clean = {
    providerId: 'google',
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  };
  expect((await post('/link-social', body, guest.token)).status).toBe(200);
  expect(await login()).toMatchObject(clean);

  const again = await post('/sign-in/social', body);
  expect(again.status).toBe(200);
  expect(((await again.json()) as { user: { id: string } }).user.id).toBe(guest.user.id);
  expect(await login()).toMatchObject(clean);

  expect((await post('/link-social', body, guest.token)).status).toBe(200);
  expect(await login()).toMatchObject(clean);
});

it('the code counter is keyed by a hash; case and spaces share it and the limit still holds', async () => {
  const store = new PgRateLimitStore(h.db);
  const email = `Player-${randomUUID()}@Example.invalid`;
  for (let i = 0; i < OTP_LIMITS.email.max; i++)
    await otpLimit(store, i % 2 === 0 ? email : ` ${email.toLowerCase()} `, '127.0.0.1', SECRET);
  await expect(otpLimit(store, email, '127.0.0.1', SECRET)).rejects.toThrow();
  const key = otpEmailKey(email, SECRET);
  expect(key).toMatch(/^otp-e:[0-9a-f]{64}$/);
  expect(otpEmailKey(email, `${SECRET}x`)).not.toBe(key);
  const rows = await h.db.select().from(rateLimits).where(eq(rateLimits.key, key));
  expect(rows[0]?.count).toBe(OTP_LIMITS.email.max + 1);
  const all = await h.db.select({ key: rateLimits.key }).from(rateLimits);
  expect(all.some((r) => r.key.toLowerCase().includes('@example.invalid'))).toBe(false);
});
