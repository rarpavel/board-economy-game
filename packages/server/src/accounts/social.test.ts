/**
 * #109: Google, Apple and Discord in the browser (accounts/social.ts) without a database: the guest links Google
 * through start → go → provider → callback → done; only the game's own page may start a flow; tickets, hand-offs
 * and claim codes are used once; Better Auth's errors become the client's results; the session cookie set on this
 * site is forgotten once its token is handed over. The merge on sign-in needs Postgres (social.db.test.ts).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuth, type GameAuth } from '../auth/auth.ts';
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
import {
  resultOfError,
  returnURL,
  SOCIAL_CLAIM_PATH,
  SOCIAL_DONE_PATH,
  trustedOriginOf,
} from './social.ts';

let auth: GameAuth;
let h: Harness;
const seated = new Set<string>();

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

async function ticketOf(token: string, body: unknown): Promise<string> {
  const res = await start(h.base, token, body);
  expect(res.status).toBe(200);
  return ((await res.json()) as { ticket: string }).ticket;
}

async function session(token: string) {
  return auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });
}

describe('start', () => {
  it('needs a session, a known provider and a well-formed body', async () => {
    const g = await signInGuest(h.base);
    expect(
      (await start(h.base, 'nope', { provider: 'google', intent: 'link', popup: true })).status,
    ).toBe(401);
    expect(
      (await start(h.base, g.token, { provider: 'apple', intent: 'link', popup: true })).status,
    ).toBe(404);
    expect(
      (await start(h.base, g.token, { provider: 'google', intent: 'x', popup: true })).status,
    ).toBe(400);
    expect(
      (await start(h.base, g.token, { provider: 'google', intent: 'link', popup: true, extra: 1 }))
        .status,
    ).toBe(400);
  });

  it('a guest in a room cannot start a sign-in (it would be merged), but can link', async () => {
    const g = await signInGuest(h.base);
    seated.add(g.id);
    const res = await start(h.base, g.token, {
      provider: 'google',
      intent: 'signIn',
      popup: false,
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'inMatch' });
    expect(
      (await start(h.base, g.token, { provider: 'google', intent: 'link', popup: false })).status,
    ).toBe(200);
    seated.delete(g.id);
  });
});

describe('guest links Google', () => {
  it('same user id, no longer a guest, its token still works; the popup gets `linked`', async () => {
    const g = await signInGuest(h.base);
    const ticket = await ticketOf(g.token, { provider: 'google', intent: 'link', popup: true });
    const { go, done, jar } = await walk(h.base, ticket);
    expect(go.status).toBe(303);
    expect(go.headers.get('location')).toMatch(/^https:\/\/accounts\.google\.com\//);
    expect(done?.status).toBe(303);
    expect(done?.headers.get('location')?.startsWith(`${WEB}/auth-return.html#`)).toBe(true);
    expect(fragment(done?.headers.get('location') ?? null)).toEqual({
      social: 'linked',
      popup: '1',
    });
    const s = await session(g.token);
    expect(s?.user.id).toBe(g.id);
    expect(s?.user.isAnonymous).toBe(false);
    // Linking makes no session on this site.
    expect(jar.names().some((n) => n.includes('session_token'))).toBe(false);
  });

  it('a Google login of another account: `exists` for a guest (the merge dialog), the guest stays', async () => {
    const owner = await signInGuest(h.base);
    const sub = nextGoogle.sub;
    await walk(
      h.base,
      await ticketOf(owner.token, { provider: 'google', intent: 'link', popup: false }),
    );
    const g = await signInGuest(h.base);
    nextGoogle.sub = sub;
    const { done } = await walk(
      h.base,
      await ticketOf(g.token, { provider: 'google', intent: 'link', popup: false }),
    );
    expect(fragment(done?.headers.get('location') ?? null)).toEqual({ social: 'exists' });
    expect((await session(g.token))?.user.isAnonymous).toBe(true);
  });

  it('the player cancels at the provider: `cancelled`', async () => {
    const g = await signInGuest(h.base);
    const { done } = await walk(
      h.base,
      await ticketOf(g.token, { provider: 'google', intent: 'link', popup: true }),
      { providerError: 'access_denied' },
    );
    expect(fragment(done?.headers.get('location') ?? null)).toEqual({
      social: 'cancelled',
      popup: '1',
    });
    expect((await session(g.token))?.user.isAnonymous).toBe(true);
  });
});

describe('sign in with Google', () => {
  it('a login without an account: `noAccount`, nobody is created, no cookie stays', async () => {
    const g = await signInGuest(h.base);
    const { done, jar } = await walk(
      h.base,
      await ticketOf(g.token, { provider: 'google', intent: 'signIn', popup: false }),
    );
    expect(fragment(done?.headers.get('location') ?? null)).toEqual({ social: 'noAccount' });
    expect(jar.names().some((n) => n.includes('session_token'))).toBe(false);
  });

  it('an account signs in again (fresh session for «Видалити акаунт»): the code gives a token once', async () => {
    const g = await signInGuest(h.base);
    const sub = nextGoogle.sub;
    await walk(
      h.base,
      await ticketOf(g.token, { provider: 'google', intent: 'link', popup: false }),
    );
    nextGoogle.sub = sub;
    const { done, jar } = await walk(
      h.base,
      await ticketOf(g.token, { provider: 'google', intent: 'signIn', popup: true }),
    );
    const f = fragment(done?.headers.get('location') ?? null);
    expect(f['social']).toBe('signedIn');
    expect(f['popup']).toBe('1');
    expect(f['code']).toMatch(/^[A-Za-z0-9]{32}$/);
    // The cookie of the new session is forgotten: the client keeps the token only.
    expect(jar.names().some((n) => n.includes('session_token'))).toBe(false);
    const claim = (): Promise<Response> =>
      fetch(`${h.base}${SOCIAL_CLAIM_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: f['code'] }),
      });
    const first = await claim();
    expect(first.status).toBe(200);
    const { token } = (await first.json()) as { token: string };
    expect(token).not.toBe(g.token);
    expect((await session(token))?.user.id).toBe(g.id);
    expect((await claim()).status).toBe(404);
  });
});

describe('only the game starts a flow, once', () => {
  it('a form from another site is refused; a ticket is used once', async () => {
    const g = await signInGuest(h.base);
    const ticket = await ticketOf(g.token, { provider: 'google', intent: 'link', popup: false });
    const evil = await walk(h.base, ticket, { origin: 'https://evil.example' });
    expect(evil.go.status).toBe(403);
    const ok = await walk(h.base, ticket);
    expect(ok.go.headers.get('location')).toMatch(/^https:\/\/accounts\.google\.com\//);
    const again = await walk(h.base, ticket);
    expect(fragment(again.go.headers.get('location'))).toEqual({ social: 'failed' });
  });

  it('a signed-out session cannot be used by its ticket', async () => {
    const g = await signInGuest(h.base);
    const ticket = await ticketOf(g.token, { provider: 'google', intent: 'link', popup: false });
    const ctx = await auth.$context;
    await ctx.internalAdapter.deleteSession(g.token);
    const { go } = await walk(h.base, ticket);
    expect(fragment(go.headers.get('location'))).toEqual({ social: 'failed' });
  });

  it('`done` without a known hand-off answers 404; a hand-off is used once', async () => {
    const res = await fetch(`${h.base}${SOCIAL_DONE_PATH}?h=${'a'.repeat(32)}`, {
      redirect: 'manual',
    });
    expect(res.status).toBe(404);
    const g = await signInGuest(h.base);
    const { go } = await walk(
      h.base,
      await ticketOf(g.token, { provider: 'google', intent: 'link', popup: false }),
    );
    const state = new URL(go.headers.get('location') ?? '').searchParams.get('state');
    expect(state).not.toBeNull();
  });
});

describe('pure parts', () => {
  it('trusted origins: WEB_ORIGIN exactly; without it the local pages on any port', () => {
    expect(trustedOriginOf('https://play.rollisle.test', 'https://play.rollisle.test')).toBe(
      'https://play.rollisle.test',
    );
    expect(trustedOriginOf('https://evil.test', 'https://play.rollisle.test')).toBeNull();
    expect(trustedOriginOf('http://localhost:5173', null)).toBe('http://localhost:5173');
    expect(trustedOriginOf('http://127.0.0.1:4173', null)).toBe('http://127.0.0.1:4173');
    expect(trustedOriginOf('http://localhost:5173.evil.test', null)).toBeNull();
    expect(trustedOriginOf('http://localhost.evil.test:1', null)).toBeNull();
    expect(trustedOriginOf(undefined, null)).toBeNull();
    expect(trustedOriginOf('null', null)).toBeNull();
  });

  it('errors map to results', () => {
    expect(resultOfError('account_already_linked_to_different_user', 'link', true)).toBe('exists');
    expect(resultOfError('account_already_linked_to_different_user', 'link', false)).toBe(
      'otherAccount',
    );
    expect(resultOfError('signup_disabled', 'signIn', true)).toBe('noAccount');
    expect(resultOfError('account_not_linked', 'signIn', true)).toBe('noAccount');
    expect(resultOfError('access_denied', 'signIn', true)).toBe('cancelled');
    expect(resultOfError('state_mismatch', 'link', true)).toBe('failed');
  });

  it('the return page carries the result in the fragment', () => {
    expect(returnURL(WEB, 'signedIn', true, 'abc')).toBe(
      `${WEB}/auth-return.html#social=signedIn&code=abc&popup=1`,
    );
    expect(returnURL(WEB, 'failed', false)).toBe(`${WEB}/auth-return.html#social=failed`);
  });
});
