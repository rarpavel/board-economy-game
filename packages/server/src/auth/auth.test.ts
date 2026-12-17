/** Spec #69 §1, §3: Better Auth on the game server's port, guests only, bearer tokens, CORS for WEB_ORIGIN. */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer } from '../server.ts';
import {
  AUTH_BASE_PATH,
  createAuth,
  GUEST_SIGNUPS_PER_HOUR,
  trustedOrigins,
  userOfToken,
  type GameAuth,
} from './auth.ts';

const PORT = 29_000 + (process.pid % 1000);
const BASE = `http://127.0.0.1:${PORT}${AUTH_BASE_PATH}`;
const WEB_ORIGIN = 'https://play.example.test';
const SECRET = 'test-secret-0123456789-abcdefghijklmnop';

let auth: GameAuth;
let server: Server;
let ip = 0;
/** A fresh client address per test, so the per-IP sign-in limit only shows where a test wants it. */
const nextIp = (): string => `198.51.100.${++ip}`;

async function signIn(headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${BASE}/sign-in/anonymous`, {
    method: 'POST',
    headers: { 'x-forwarded-for': nextIp(), ...headers },
  });
}

beforeAll(async () => {
  auth = createAuth({ secret: SECRET, db: null, webOrigin: WEB_ORIGIN });
  server = createGameServer({ auth, webOrigin: WEB_ORIGIN });
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

describe('guest sign-in', () => {
  it('creates a guest with a generated nick and returns a bearer token, no cookie needed', async () => {
    const res = await signIn({ 'accept-language': 'en-GB' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      token: string;
      user: { id: string; nick: string; isAnonymous: boolean };
    };
    expect(body.token).toMatch(/\S{16,}/);
    expect(body.user.nick).toMatch(/^[\p{L}]+ \d{4}$/u);
    expect(body.user.isAnonymous).toBe(true);
    const signed = res.headers.get('set-auth-token');
    expect(signed).not.toBeNull();

    for (const token of [body.token, signed ?? '']) {
      const session = await fetch(`${BASE}/get-session`, {
        headers: { authorization: `Bearer ${token}` },
      });
      expect(session.status).toBe(200);
      const s = (await session.json()) as { user: { id: string; nick: string } } | null;
      expect(s?.user.id).toBe(body.user.id);
      expect(s?.user.nick).toBe(body.user.nick);
    }
    expect(await userOfToken(auth, body.token)).toEqual({
      id: body.user.id,
      nick: body.user.nick,
      finishedMatches: 0,
    });
  });

  it('a Ukrainian client gets a Ukrainian nick', async () => {
    const res = await signIn({ 'accept-language': 'uk-UA,uk;q=0.9' });
    const body = (await res.json()) as { user: { nick: string } };
    expect(body.user.nick).toMatch(/^[А-ЩЬЮЯҐЄІЇа-щьюяґєії]+ \d{4}$/u);
  });

  it('a missing, forged or garbage token is no session', async () => {
    expect(await userOfToken(auth, null)).toBeNull();
    expect(await userOfToken(auth, '')).toBeNull();
    expect(await userOfToken(auth, 'not-a-token')).toBeNull();
    expect(await userOfToken(auth, 'abc.def')).toBeNull();
    const res = await fetch(`${BASE}/get-session`, { headers: { authorization: 'Bearer nope' } });
    expect(await res.json()).toBeNull();
  });

  it(`refuses the ${GUEST_SIGNUPS_PER_HOUR + 1}th guest from one IP within an hour`, async () => {
    const from = { 'x-forwarded-for': '203.0.113.9' };
    for (let i = 0; i < GUEST_SIGNUPS_PER_HOUR; i++) {
      expect(
        (await fetch(`${BASE}/sign-in/anonymous`, { method: 'POST', headers: from })).status,
      ).toBe(200);
    }
    expect(
      (await fetch(`${BASE}/sign-in/anonymous`, { method: 'POST', headers: from })).status,
    ).toBe(429);
    // Another address is not affected.
    expect((await signIn()).status).toBe(200);
    // Without a forwarded address the guest limit does not lump every client into one bucket.
    for (let i = 0; i <= GUEST_SIGNUPS_PER_HOUR; i++) {
      expect((await fetch(`${BASE}/sign-in/anonymous`, { method: 'POST' })).status).toBe(200);
    }
  });
});

describe('only the anonymous and bearer plugins', () => {
  it('configures exactly these plugin ids', () => {
    expect((auth.options.plugins ?? []).map((p) => p.id).sort()).toEqual(['anonymous', 'bearer']);
  });

  it('email and social routes do not sign anyone in', async () => {
    const json = { 'content-type': 'application/json', 'x-forwarded-for': nextIp() };
    const signUp = await fetch(`${BASE}/sign-up/email`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'a@example.test', password: 'password-123456', name: 'A' }),
    });
    expect(signUp.ok).toBe(false);
    expect(signUp.headers.get('set-auth-token')).toBeNull();
    const signInEmail = await fetch(`${BASE}/sign-in/email`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ email: 'a@example.test', password: 'password-123456' }),
    });
    expect(signInEmail.ok).toBe(false);
    const social = await fetch(`${BASE}/sign-in/social`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ provider: 'google' }),
    });
    expect(social.ok).toBe(false);
  });

  it('a guest can call nothing but sign-in, get-session and sign-out', async () => {
    const res = await signIn();
    const { token } = (await res.json()) as { token: string };
    const as = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    const update = await fetch(`${BASE}/update-user`, {
      method: 'POST',
      headers: as,
      body: JSON.stringify({ name: 'Unfiltered name that is long', image: 'https://x.test/a' }),
    });
    expect(update.status).toBe(404);
    const del = await fetch(`${BASE}/delete-anonymous-user`, {
      method: 'POST',
      headers: as,
      body: '{}',
    });
    expect(del.status).toBe(404);
    const delUser = await fetch(`${BASE}/delete-user`, { method: 'POST', headers: as, body: '{}' });
    expect(delUser.status).toBe(404);
    const session = await fetch(`${BASE}/get-session`, { headers: as });
    const s = (await session.json()) as { user: { name: string; image: string | null } } | null;
    expect(s?.user.name).toMatch(/^[\p{L}]+ \d{4}$/u);
    expect(s?.user.image ?? null).toBeNull();
    const out = await fetch(`${BASE}/sign-out`, { method: 'POST', headers: as, body: '{}' });
    expect(out.status).toBe(200);
    expect(await userOfToken(auth, token)).toBeNull();
  });
});

describe('HTTP', () => {
  it('answers CORS preflights for WEB_ORIGIN only and exposes the token header', async () => {
    const pre = await fetch(`${BASE}/sign-in/anonymous`, {
      method: 'OPTIONS',
      headers: {
        origin: WEB_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization',
      },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);
    expect(pre.headers.get('access-control-allow-headers')?.toLowerCase()).toContain(
      'authorization',
    );

    const evil = await fetch(`${BASE}/get-session`, {
      headers: { origin: 'https://evil.example.test' },
    });
    expect(evil.headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);

    const res = await signIn({ origin: WEB_ORIGIN });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);
    expect(res.headers.get('access-control-expose-headers')?.toLowerCase()).toContain(
      'set-auth-token',
    );
  });

  it('matchmaking routes still answer next to the auth routes', async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/`);
    expect(res.status).toBe(200);
    const missing = await fetch(`http://127.0.0.1:${PORT}/api/other`);
    expect(missing.status).toBe(404);
  });
});

describe('trusted origins', () => {
  it('WEB_ORIGIN only; without it the local dev pages outside production, none in production', () => {
    expect(trustedOrigins('https://play.example.test', 'production')).toEqual([
      'https://play.example.test',
    ]);
    expect(trustedOrigins(null, 'production')).toEqual([]);
    expect(trustedOrigins(null, 'development')).toEqual([
      'http://localhost:*',
      'http://127.0.0.1:*',
    ]);
  });

  it('a page from another local port may sign in when no WEB_ORIGIN is set (dev, e2e)', async () => {
    const dev = createAuth({ secret: SECRET, db: null, webOrigin: null, rateLimit: false });
    const res = await dev.handler(
      new Request('http://127.0.0.1:2577/api/auth/sign-in/anonymous', {
        method: 'POST',
        headers: { origin: 'http://127.0.0.1:5183' },
      }),
    );
    // Better Auth skips its origin check under NODE_ENV=test, so the refusal side is covered by the list above.
    expect(res.status).toBe(200);
  });
});
