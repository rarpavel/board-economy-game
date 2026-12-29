/**
 * З1030: signing in from a device with no session yet, before any age step. The server itself guarantees that this
 * reaches only an account that exists: nobody is created, nothing is linked, and the account keeps its 13–17 record.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from '../auth/auth.ts';
import { CLIENT_IP_HEADER, MemoryRateLimitStore } from '../rate-limit.ts';
import {
  fragment,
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
import { SESSIONLESS_START_LIMIT, SOCIAL_CLAIM_PATH, SOCIAL_START_PATH } from './social.ts';
import { SOCIAL_APP_CLAIM_PATH, SOCIAL_APP_START_PATH } from './social-app.ts';

let auth: GameAuth;
let h: Harness;
const codes = new Map<string, string>();

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
    rateLimit: false,
    socialLogins: testSocialLogins,
    emailSender: (email, otp) => {
      codes.set(email, otp);
      return Promise.resolve();
    },
  });
  h = await startHarness(auth, {
    db: null,
    webOrigin: null,
    baseURL: null,
    providers: ['google'],
    holdsSeat: () => false,
    limits: new MemoryRateLimitStore(),
  });
});
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  mockGoogleTokenEndpoint();
  nextGoogle.sub = randomUUID();
  nextGoogle.email = `${randomUUID()}@gmail.test`;
  codes.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${h.base}${path}`, {
    method: 'POST',
    headers: { origin: WEB, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
const session = (token: string) =>
  auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });
const userCount = async (): Promise<number> => {
  const ctx = await auth.$context;
  return ctx.internalAdapter.countTotalUsers();
};
const SIGN_IN = { provider: 'google', intent: 'signIn', popup: true };

/** An account with Google, 13–17 by its age step when `minorUntil` is given. */
async function googleAccount(minorUntil?: string): Promise<string> {
  const res = await post(
    `${AUTH_BASE_PATH}/sign-in/anonymous`,
    minorUntil === undefined ? {} : { minorUntil },
  );
  const g = (await res.json()) as { token: string; user: { id: string } };
  const linked = await start(h.base, g.token, { ...SIGN_IN, intent: 'link' });
  const { ticket } = (await linked.json()) as { ticket: string };
  const { done } = await walk(h.base, ticket);
  expect(fragment(done?.headers.get('location') ?? null)['social']).toBe('linked');
  return g.user.id;
}

async function browserSignIn(): Promise<Record<string, string>> {
  const res = await post(SOCIAL_START_PATH, SIGN_IN);
  expect(res.status).toBe(200);
  const { ticket } = (await res.json()) as { ticket: string };
  const { done } = await walk(h.base, ticket);
  return fragment(done?.headers.get('location') ?? null);
}

/** Google's way back to the app: the fragment of `/app-return.html`. */
async function appBack(url: string): Promise<string> {
  const state = new URL(url).searchParams.get('state') ?? '';
  const res = await fetch(
    `${h.base}${AUTH_BASE_PATH}/callback/google?state=${state}&code=google-code`,
    { redirect: 'manual' },
  );
  return fragment(res.headers.get('location'))['code'] ?? '';
}
const appStart = async (): Promise<{ url: string; key: string }> => {
  const res = await post(SOCIAL_APP_START_PATH, { provider: 'google', intent: 'signIn' });
  expect(res.status).toBe(200);
  return (await res.json()) as { url: string; key: string };
};

const inYears = (n: number): string => `${new Date().getUTCFullYear() + n}-01-01`;

describe('Google in the browser', () => {
  it('reaches the existing account, which keeps its 13–17 record; nobody is created', async () => {
    const until = inYears(2);
    const id = await googleAccount(until);
    const before = await userCount();
    const back = await browserSignIn();
    expect(back['social']).toBe('signedIn');
    const { token } = (await (await post(SOCIAL_CLAIM_PATH, { code: back['code'] })).json()) as {
      token: string;
    };
    const s = await session(token);
    expect(s?.user.id).toBe(id);
    expect(new Date(String(s?.user.minorUntil)).toISOString().slice(0, 10)).toBe(until);
    expect(await userCount()).toBe(before);
  });

  it('a login without an account: `noAccount`, no code, nobody is created', async () => {
    const before = await userCount();
    const back = await browserSignIn();
    expect(back).toMatchObject({ social: 'noAccount' });
    expect(back['code']).toBeUndefined();
    expect(await userCount()).toBe(before);
  });

  it('linking still needs a session, and an unknown token is not «no session»', async () => {
    expect((await post(SOCIAL_START_PATH, { ...SIGN_IN, intent: 'link' })).status).toBe(401);
    const bad = await post(SOCIAL_START_PATH, SIGN_IN, { authorization: 'Bearer nope' });
    expect(bad.status).toBe(401);
  });

  it('starts from one address are limited; a player with a session is not', async () => {
    const from = { [CLIENT_IP_HEADER]: '203.0.113.7' };
    for (let i = 0; i < SESSIONLESS_START_LIMIT.max; i++)
      expect((await post(SOCIAL_START_PATH, SIGN_IN, from)).status).toBe(200);
    expect((await post(SOCIAL_START_PATH, SIGN_IN, from)).status).toBe(429);
    const app = { provider: 'google', intent: 'signIn' };
    expect((await post(SOCIAL_APP_START_PATH, app, from)).status).toBe(429);
    const g = await signInGuest(h.base);
    const own = { ...from, authorization: `Bearer ${g.token}` };
    expect((await post(SOCIAL_START_PATH, SIGN_IN, own)).status).toBe(200);
  });
});

describe('Google in the app shells', () => {
  it('only the device with the key of the start gets the account', async () => {
    const id = await googleAccount();
    const mine = await appStart();
    const other = await appStart();
    const code = await appBack(mine.url);
    // The code alone, as a thief or a planted link has it: refused, and not used up.
    expect((await post(SOCIAL_APP_CLAIM_PATH, { code })).status).toBe(401);
    const res = await post(SOCIAL_APP_CLAIM_PATH, { code, key: mine.key });
    const out = (await res.json()) as { result: string; token: string };
    expect(out.result).toBe('signedIn');
    expect((await session(out.token))?.user.id).toBe(id);
    // Somebody else's key opens nothing, nor does a session that did not start the flow.
    const second = await appBack((await appStart()).url);
    expect((await post(SOCIAL_APP_CLAIM_PATH, { code: second, key: other.key })).status).toBe(404);
    const third = await appBack((await appStart()).url);
    const g = await signInGuest(h.base);
    const asGuest = { authorization: `Bearer ${g.token}` };
    expect((await post(SOCIAL_APP_CLAIM_PATH, { code: third }, asGuest)).status).toBe(404);
  });

  it('a login without an account: `noAccount`, no token, nobody is created; no link without a session', async () => {
    const before = await userCount();
    const s = await appStart();
    const res = await post(SOCIAL_APP_CLAIM_PATH, { code: await appBack(s.url), key: s.key });
    expect(await res.json()).toEqual({ result: 'noAccount' });
    expect(await userCount()).toBe(before);
    const link = await post(SOCIAL_APP_START_PATH, { provider: 'google', intent: 'link' });
    expect(link.status).toBe(401);
  });
});

describe('the email code', () => {
  it('an address without an account gets no letter, and no code signs in; nobody is created', async () => {
    const email = `${randomUUID()}@example.com`;
    const before = await userCount();
    const sent = await post(`${AUTH_BASE_PATH}/email-otp/send-verification-otp`, {
      email,
      type: 'sign-in',
    });
    expect(sent.status).toBe(200);
    expect(codes.has(email)).toBe(false);
    const res = await post(`${AUTH_BASE_PATH}/sign-in/email-otp`, { email, otp: '123456' });
    expect(res.ok).toBe(false);
    expect(await userCount()).toBe(before);
  });
});
