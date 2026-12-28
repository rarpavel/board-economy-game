/**
 * Google in the app shells (social-app.ts, docs/specs/109-app-google-sign-in.md) without a database: the return from
 * Google changes nothing, only a claim from the session that started the flow does, and once. The merge on sign-in
 * needs Postgres (social-app.db.test.ts).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_BASE_PATH, createAuth, type GameAuth } from '../auth/auth.ts';
import { APP_CODE_TTL_MS, isAppCallback } from './social-app.ts';
import {
  appClaim,
  appReturn,
  appStart,
  mockGoogleTokenEndpoint,
  nextGoogle,
  signInGuest,
  startHarness,
  testSocialLogins,
  WEB,
  type Harness,
} from './social-harness.test-util.ts';
import { SOCIAL_TTL_MS } from './social.ts';

let auth: GameAuth;
let h: Harness;
const seated = new Set<string>();
let elsewhere = false;
let skew = 0;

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
    holdsSeat: (id) => seated.has(id),
    seatElsewhere: () => Promise.resolve(elsewhere),
    now: () => Date.now() + skew,
  });
});
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  mockGoogleTokenEndpoint();
  nextGoogle.sub = randomUUID();
  nextGoogle.email = `${randomUUID()}@gmail.test`;
  skew = 0;
  elsewhere = false;
  seated.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const session = (token: string) =>
  auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });

async function urlOf(token: string, intent: 'link' | 'signIn'): Promise<string> {
  const res = await appStart(h.base, token, { provider: 'google', intent });
  expect(res.status).toBe(200);
  return ((await res.json()) as { url: string }).url;
}

/** The whole way for one session: start, Google, back, claim. */
async function whole(token: string, intent: 'link' | 'signIn') {
  const back = await appReturn(h.base, await urlOf(token, intent));
  return (await appClaim(h.base, token, back.code)).json() as Promise<{
    result: string;
    token?: string;
  }>;
}

describe('start', () => {
  it('answers Google’s own address with PKCE, a choice of account and the callback Google knows', async () => {
    const g = await signInGuest(h.base);
    const url = new URL(await urlOf(g.token, 'link'));
    expect(url.origin).toBe('https://accounts.google.com');
    const q = url.searchParams;
    expect(q.get('state')).toMatch(/^app-[A-Za-z0-9]{32}$/);
    expect(q.get('redirect_uri')).toBe(`${h.base}${AUTH_BASE_PATH}/callback/google`);
    expect(q.get('code_challenge_method')).toBe('S256');
    expect(q.get('prompt')).toBe('select_account');
  });

  it('needs the game’s page, a session, Google and a well-formed body', async () => {
    const g = await signInGuest(h.base);
    const ok = { provider: 'google', intent: 'link' };
    expect((await appStart(h.base, g.token, ok, 'https://evil.example')).status).toBe(403);
    expect((await appStart(h.base, 'nope', ok)).status).toBe(401);
    expect((await appStart(h.base, g.token, { ...ok, provider: 'discord' })).status).toBe(400);
    expect((await appStart(h.base, g.token, { ...ok, extra: 1 })).status).toBe(400);
  });

  it('a guest at a table, here or on the other slot, cannot start a sign-in but can link', async () => {
    const g = await signInGuest(h.base);
    seated.add(g.id);
    const signIn = { provider: 'google', intent: 'signIn' };
    expect((await appStart(h.base, g.token, signIn)).status).toBe(409);
    expect((await appStart(h.base, g.token, { ...signIn, intent: 'link' })).status).toBe(200);
    seated.clear();
    elsewhere = true;
    expect((await appStart(h.base, g.token, signIn)).status).toBe(409);
  });
});

describe('link', () => {
  it('changes nothing until the claim; then the same player has an account and the same token', async () => {
    const g = await signInGuest(h.base);
    const back = await appReturn(h.base, await urlOf(g.token, 'link'));
    expect(back.res.status).toBe(303);
    expect(back.location.startsWith(`${WEB}/app-return.html#code=`)).toBe(true);
    expect(back.res.headers.getSetCookie()).toEqual([]);
    expect((await session(g.token))?.user.isAnonymous).toBe(true);
    const res = await appClaim(h.base, g.token, back.code);
    expect(await res.json()).toEqual({ result: 'linked' });
    const s = await session(g.token);
    expect(s?.user.id).toBe(g.id);
    expect(s?.user.isAnonymous).toBe(false);
  });

  it('a login of another account: `exists` for a guest, `otherAccount` for an account; nobody changes', async () => {
    const owner = await signInGuest(h.base);
    const { sub, email } = nextGoogle;
    expect((await whole(owner.token, 'link')).result).toBe('linked');
    const g = await signInGuest(h.base);
    expect((await whole(g.token, 'link')).result).toBe('exists');
    expect((await session(g.token))?.user.isAnonymous).toBe(true);
    nextGoogle.sub = randomUUID();
    expect((await whole(g.token, 'link')).result).toBe('linked');
    Object.assign(nextGoogle, { sub, email });
    expect((await whole(g.token, 'link')).result).toBe('otherAccount');
  });
});

describe('sign in', () => {
  it('a login without an account: `noAccount`, no token', async () => {
    const g = await signInGuest(h.base);
    expect(await whole(g.token, 'signIn')).toEqual({ result: 'noAccount' });
  });

  it('an account signs in again: a new token of the same player', async () => {
    const g = await signInGuest(h.base);
    await whole(g.token, 'link');
    const r = await whole(g.token, 'signIn');
    expect(r.result).toBe('signedIn');
    expect(r.token).not.toBe(g.token);
    expect((await session(r.token ?? ''))?.user.id).toBe(g.id);
  });

  it('an account never switches to another account', async () => {
    const other = await signInGuest(h.base);
    const { sub, email } = nextGoogle;
    await whole(other.token, 'link');
    const g = await signInGuest(h.base);
    nextGoogle.sub = randomUUID();
    await whole(g.token, 'link');
    Object.assign(nextGoogle, { sub, email });
    expect(await whole(g.token, 'signIn')).toEqual({ result: 'otherAccount' });
  });

  it('a guest who sat down meanwhile: `inMatch`, and Google is not even asked', async () => {
    const owner = await signInGuest(h.base);
    await whole(owner.token, 'link');
    const g = await signInGuest(h.base);
    const back = await appReturn(h.base, await urlOf(g.token, 'signIn'));
    seated.add(g.id);
    const res = await appClaim(h.base, g.token, back.code);
    expect(await res.json()).toEqual({ result: 'inMatch' });
  });
});

describe('only the session that started the flow gets anything', () => {
  it('somebody else’s link opened by a player links nothing, whoever claims the code', async () => {
    const attacker = await signInGuest(h.base);
    const victim = await signInGuest(h.base);
    // The victim opens the attacker's link and picks an account; the code lands on the victim's device.
    const back = await appReturn(h.base, await urlOf(attacker.token, 'link'));
    expect((await appClaim(h.base, victim.token, back.code)).status).toBe(404);
    // The wrong session burnt it, so it is no use to the attacker either.
    expect((await appClaim(h.base, attacker.token, back.code)).status).toBe(404);
    expect((await session(attacker.token))?.user.isAnonymous).toBe(true);
    expect((await session(victim.token))?.user.isAnonymous).toBe(true);
  });

  it('another session of the same player is not the one that started', async () => {
    const g = await signInGuest(h.base);
    await whole(g.token, 'link');
    const second = (await whole(g.token, 'signIn')).token ?? '';
    const back = await appReturn(h.base, await urlOf(g.token, 'signIn'));
    expect((await appClaim(h.base, second, back.code)).status).toBe(404);
  });

  it('no session: 401 and the code still works for its owner, once', async () => {
    const g = await signInGuest(h.base);
    const back = await appReturn(h.base, await urlOf(g.token, 'link'));
    expect((await appClaim(h.base, 'nope', back.code)).status).toBe(401);
    expect((await appClaim(h.base, g.token, back.code)).status).toBe(200);
    expect((await appClaim(h.base, g.token, back.code)).status).toBe(404);
  });

  it('a malformed code is 400', async () => {
    const g = await signInGuest(h.base);
    expect((await appClaim(h.base, g.token, 'short')).status).toBe(400);
  });
});

describe('the way back from Google', () => {
  it('a state is good once and for 10 minutes; a code for 2', async () => {
    const g = await signInGuest(h.base);
    const url = await urlOf(g.token, 'link');
    const back = await appReturn(h.base, url);
    expect((await appReturn(h.base, url)).res.status).toBe(404);
    skew = APP_CODE_TTL_MS + 1000;
    expect((await appClaim(h.base, g.token, back.code)).status).toBe(404);
    skew = 0;
    const late = await urlOf(g.token, 'link');
    skew = SOCIAL_TTL_MS + 1000;
    expect((await appReturn(h.base, late)).res.status).toBe(404);
  });

  it('cancelled and refused say so to the app', async () => {
    const g = await signInGuest(h.base);
    const cancelled = await appReturn(h.base, await urlOf(g.token, 'link'), 'access_denied');
    expect(cancelled.location).toBe(`${WEB}/app-return.html#error=cancelled`);
    const other = await appReturn(h.base, await urlOf(g.token, 'link'), 'server_error');
    expect(other.location).toBe(`${WEB}/app-return.html#error=failed`);
  });

  it('takes only its own states: the browser flow stays Better Auth’s', () => {
    const at = (state: string) => `${AUTH_BASE_PATH}/callback/google?code=x&state=${state}`;
    expect(isAppCallback(at('app-abc'))).toBe(true);
    expect(isAppCallback(at('abc'))).toBe(false);
    expect(isAppCallback(`${AUTH_BASE_PATH}/callback/google`)).toBe(false);
    expect(isAppCallback(`${AUTH_BASE_PATH}/callback/discord?state=app-abc`)).toBe(false);
  });
});
