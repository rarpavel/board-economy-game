/**
 * Spec §25 З331: a provider's sign-in handed over by code leaves the session cookie once the page on this address
 * claims the token (`done` still forgets the one Better Auth set during the redirects), so a later localStorage wipe
 * does not lose the account (З330).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from '../auth/auth.ts';
import {
  fragment,
  mockGoogleTokenEndpoint,
  nextGoogle,
  signInGuest,
  start,
  startHarness,
  testSocialLogins,
  walk,
  type Harness,
} from './social-harness.test-util.ts';
import { SOCIAL_CLAIM_PATH } from './social.ts';

let auth: GameAuth;
let h: Harness;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
    rateLimit: false,
    socialLogins: testSocialLogins,
  });
  h = await startHarness(auth, {
    db: null,
    webOrigin: null,
    baseURL: null,
    providers: ['google'],
    holdsSeat: () => false,
  });
});
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  mockGoogleTokenEndpoint();
  nextGoogle.sub = randomUUID();
  nextGoogle.email = `${randomUUID()}@gmail.test`;
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function signedInCode(): Promise<{ code: string; userId: string }> {
  const g = await signInGuest(h.base);
  const sub = nextGoogle.sub;
  const ticket = async (intent: 'link' | 'signIn'): Promise<string> =>
    (
      (await (
        await start(h.base, g.token, { provider: 'google', intent, popup: false })
      ).json()) as {
        ticket: string;
      }
    ).ticket;
  await walk(h.base, await ticket('link'));
  nextGoogle.sub = sub;
  const { done, jar } = await walk(h.base, await ticket('signIn'));
  expect(jar.names().some((n) => n.includes('session_token'))).toBe(false);
  const f = fragment(done?.headers.get('location') ?? null);
  expect(f['social']).toBe('signedIn');
  return { code: f['code'] ?? '', userId: g.id };
}

const claim = (code: string, origin?: string): Promise<Response> =>
  fetch(`${h.base}${SOCIAL_CLAIM_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin === undefined ? {} : { origin }) },
    body: JSON.stringify({ code }),
  });

const sessionCookieOf = (res: Response): string | null =>
  res.headers
    .getSetCookie()
    .find((c) => /session_token=[^;]/.test(c))
    ?.split(';')[0] ?? null;

it('the claim from the page on this address keeps the account session in a cookie', async () => {
  const { code, userId } = await signedInCode();
  const res = await claim(code, new URL(h.base).origin);
  expect(res.status).toBe(200);
  const { token } = (await res.json()) as { token: string };
  const cookie = sessionCookieOf(res);
  expect(decodeURIComponent(cookie ?? '')).toContain(`=${token}.`);
  const back = await fetch(`${h.base}${AUTH_BASE_PATH}/get-session`, {
    headers: { cookie: cookie ?? '' },
  });
  expect(((await back.json()) as { user?: { id: string } } | null)?.user?.id).toBe(userId);
});

it('a claim from another site gets the token but no cookie', async () => {
  const { code } = await signedInCode();
  const res = await claim(code, 'https://evil.example');
  expect(res.status).toBe(200);
  expect(sessionCookieOf(res)).toBeNull();
});
