/**
 * #109 test harness for the provider flows: an HTTP server with Better Auth and the four social routes, a mocked
 * Google (the token endpoint answers an id token that is the profile as JSON) and a tiny cookie jar, so a test walks
 * start → go → provider → callback → done → claim the way a browser does.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { toNodeHandler } from 'better-auth/node';
import type { GoogleProfile } from 'better-auth/social-providers';
import { vi } from 'vitest';
import { AUTH_BASE_PATH, type GameAuth } from '../auth/auth.ts';
import type { SocialLogins } from '../auth/logins.ts';
import {
  handleSocialClaim,
  handleSocialDone,
  handleSocialGo,
  handleSocialStart,
  SOCIAL_CLAIM_PATH,
  SOCIAL_DONE_PATH,
  SOCIAL_GO_PATH,
  SOCIAL_START_PATH,
  type SocialDeps,
} from './social.ts';
import {
  handleSocialAppCallback,
  handleSocialAppClaim,
  handleSocialAppStart,
  isAppCallback,
  SOCIAL_APP_CLAIM_PATH,
  SOCIAL_APP_START_PATH,
} from './social-app.ts';

export const WEB = 'http://localhost:5173';

/** The profile Google «returns» for the next code exchange. */
export const nextGoogle: { sub: string; email: string } = { sub: 'x', email: 'x@gmail.test' };

export const testSocialLogins: SocialLogins = {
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

/** Google's token endpoint answers with `nextGoogle`; every other request goes out as usual. */
export function mockGoogleTokenEndpoint(): void {
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            access_token: 'at',
            token_type: 'Bearer',
            expires_in: 3600,
            id_token: JSON.stringify(nextGoogle),
          }),
          { headers: { 'content-type': 'application/json' } },
        ),
      );
    }
    return real(input, init);
  });
}

export interface Harness {
  readonly base: string;
  readonly close: () => Promise<void>;
}

export async function startHarness(
  auth: GameAuth,
  deps: Omit<SocialDeps, 'auth'>,
): Promise<Harness> {
  const all: SocialDeps = { auth, ...deps };
  const authHandler = toNodeHandler(auth);
  const server: Server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (isAppCallback(req.url)) return void handleSocialAppCallback(all, req, res);
    if (path === SOCIAL_APP_START_PATH) return void handleSocialAppStart(all, req, res);
    if (path === SOCIAL_APP_CLAIM_PATH) return void handleSocialAppClaim(all, req, res);
    if (path?.startsWith(`${AUTH_BASE_PATH}/`)) return void authHandler(req, res);
    if (path === SOCIAL_START_PATH) return void handleSocialStart(all, req, res);
    if (path === SOCIAL_GO_PATH) return void handleSocialGo(all, req, res);
    if (path === SOCIAL_DONE_PATH) return void handleSocialDone(all, req, res);
    if (path === SOCIAL_CLAIM_PATH) return void handleSocialClaim(all, req, res);
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

/** A browser's cookies for the server's site. */
export class Jar {
  private readonly cookies = new Map<string, string>();

  take(res: Response): void {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const eq = pair?.indexOf('=') ?? -1;
      if (pair === undefined || eq < 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1);
      if (value === '' || /max-age=0/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  header(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  names(): string[] {
    return [...this.cookies.keys()];
  }
}

export async function signInGuest(base: string): Promise<{ id: string; token: string }> {
  const res = await fetch(`${base}${AUTH_BASE_PATH}/sign-in/anonymous`, {
    method: 'POST',
    headers: { origin: WEB, 'content-type': 'application/json' },
    body: '{}',
  });
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { id: body.user.id, token: body.token };
}

export async function start(base: string, token: string, body: unknown): Promise<Response> {
  return fetch(`${base}${SOCIAL_START_PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** The fragment of `{origin}/auth-return.html#…` as a map. */
export function fragment(location: string | null): Record<string, string> {
  const u = new URL(location ?? 'http://x/');
  return Object.fromEntries(new URLSearchParams(u.hash.slice(1)));
}

/**
 * The whole browser walk after `start`: the form post, the provider's consent (straight back with a code, or with
 * `providerError`), Better Auth's callback and `done`. Returns where `done` sends the browser.
 */
export async function walk(
  base: string,
  ticket: string,
  opts: { providerError?: string; origin?: string; jar?: Jar } = {},
): Promise<{ go: Response; done: Response | null; jar: Jar }> {
  const jar = opts.jar ?? new Jar();
  const go = await fetch(`${base}${SOCIAL_GO_PATH}`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      origin: opts.origin ?? WEB,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ ticket }).toString(),
  });
  jar.take(go);
  const provider = go.headers.get('location') ?? '';
  if (!provider.startsWith('https://accounts.google.com/')) return { go, done: null, jar };
  const state = new URL(provider).searchParams.get('state') ?? '';
  const q = new URLSearchParams(
    opts.providerError === undefined
      ? { code: 'c0de', state }
      : { error: opts.providerError, state },
  );
  const callback = await fetch(`${base}${AUTH_BASE_PATH}/callback/google?${q.toString()}`, {
    redirect: 'manual',
    headers: { cookie: jar.header() },
  });
  jar.take(callback);
  const next = callback.headers.get('location') ?? '';
  if (!next.startsWith(`${base}${SOCIAL_DONE_PATH}`)) {
    throw new Error(`callback went to ${next} (${callback.status})`);
  }
  const done = await fetch(next, { redirect: 'manual', headers: { cookie: jar.header() } });
  jar.take(done);
  return { go, done, jar };
}

/** The app shells' flow (social-app.ts): what the page inside the shell asks. */
export async function appStart(
  base: string,
  token: string,
  body: unknown,
  origin: string = WEB,
): Promise<Response> {
  return fetch(`${base}${SOCIAL_APP_START_PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', origin },
    body: JSON.stringify(body),
  });
}

/** The system browser at Google: back with a code, or with `providerError`. It has no session and no cookies. */
export async function appReturn(
  base: string,
  url: string,
  providerError?: string,
): Promise<{ res: Response; location: string; code: string }> {
  const state = new URL(url).searchParams.get('state') ?? '';
  const q = new URLSearchParams(
    providerError === undefined ? { code: 'c0de', state } : { error: providerError, state },
  );
  const res = await fetch(`${base}${AUTH_BASE_PATH}/callback/google?${q.toString()}`, {
    redirect: 'manual',
  });
  const location = res.headers.get('location') ?? '';
  return { res, location, code: location === '' ? '' : (fragment(location)['code'] ?? '') };
}

export async function appClaim(base: string, token: string, code: string): Promise<Response> {
  return fetch(`${base}${SOCIAL_APP_CLAIM_PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', origin: WEB },
    body: JSON.stringify({ code }),
  });
}
