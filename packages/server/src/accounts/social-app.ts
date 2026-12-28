/**
 * Google in the app shells (docs/specs/109-app-google-sign-in.md, ADR 0010). Google refuses embedded views, so the
 * shell opens it in the system browser, which has neither the game's session nor its cookies. A page that started the
 * browser flow (social.ts) by link would link the login of whoever opens it to the sender's guest, so here the way back
 * from Google changes nothing:
 * - `POST …/app/start` (bearer, from the game's page) `{ provider, intent }` → `{ url }`, Google's own page. The state
 *   is one use, 10 minutes, and remembers the session that asked.
 * - Google comes back to Better Auth's callback address (the one registered with Google) with that state. The server
 *   keeps Google's code, unexchanged, under a one-use return code (2 minutes) and ends on
 *   `{origin}/app-return.html#code=…` or `#error=cancelled|failed`, which opens the app.
 * - `POST …/app/claim` (bearer) `{ code }` → `{ result, token? }`: only the session that started the flow gets
 *   anything. Here Google's code is exchanged and the login linked, or signed in to and the guest merged (D165).
 * So a return code that leaked or was planted is worth nothing: the thief lacks the session, and the app of a player who
 * opened somebody else's link is not the session either.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { AUTH_BASE_PATH } from '../auth/auth.ts';
import { keepSessionCookie } from '../auth/session-cookie.ts';
import { readBody, send } from '../profile.ts';
import { CLIENT_IP_HEADER } from '../rate-limit.ts';
import { isDeleting } from './deleting.ts';
import {
  baseOf,
  bearer,
  put,
  redirect,
  Secret,
  settleSignIn,
  SOCIAL_TTL_MS,
  socialSecret,
  take,
  trustedOriginOf,
  type SocialDeps,
  type SocialResult,
} from './social.ts';

export const SOCIAL_APP_START_PATH = '/api/account/social/app/start';
export const SOCIAL_APP_CLAIM_PATH = '/api/account/social/app/claim';
/** The client's static page that opens the app again. */
export const APP_RETURN_PAGE = '/app-return.html';
/** The app claims at once; the rest is the player's «Open the app?». */
export const APP_CODE_TTL_MS = 2 * 60_000;

const CALLBACK_PATH = `${AUTH_BASE_PATH}/callback/google`;
/** Better Auth's own states are letters and digits only, so this prefix never meets one. */
const STATE_PREFIX = 'app-';

const STATE = (id: string): string => `social-app-state:${id}`;
const CODE = (id: string): string => `social-app-code:${id}`;

/** Google only: the shells offer nothing else, and the id token path below needs a provider with id tokens. */
const StartBody = z.strictObject({
  provider: z.literal('google'),
  intent: z.enum(['link', 'signIn']),
});
const Flow = z.object({
  userId: z.string(),
  /** The session that started the flow; the claim must come from it. */
  token: z.string(),
  guest: z.boolean(),
  intent: z.enum(['link', 'signIn']),
  origin: z.string(),
  redirectURI: z.string(),
  codeVerifier: z.string(),
});
const Returned = Flow.extend({ googleCode: z.string() });
type Returned = z.infer<typeof Returned>;

/** The provider's return of a flow started here (server.ts asks before Better Auth sees the request). */
export function isAppCallback(url: string | undefined): boolean {
  const u = new URL(url ?? '/', 'http://x');
  return (
    u.pathname === CALLBACK_PATH && (u.searchParams.get('state') ?? '').startsWith(STATE_PREFIX)
  );
}

async function googleOf(deps: SocialDeps) {
  const ctx = await deps.auth.$context;
  const google = ctx.socialProviders.find((p) => p.id === 'google');
  if (google === undefined) throw new Error('google is not configured');
  return google;
}

/** A guest at a table is not merged (409 `inMatch`, the same rule as the browser and the email code). */
async function seated(
  deps: SocialDeps,
  userId: string,
  authorization: string | undefined,
): Promise<boolean> {
  if (deps.holdsSeat(userId)) return true;
  return (
    deps.seatElsewhere != null &&
    authorization !== undefined &&
    (await deps.seatElsewhere(authorization))
  );
}

function failed(res: ServerResponse, step: string, e: unknown): void {
  console.error(`social app ${step} failed`, (e as Error).message);
  if (!res.headersSent) send(res, 500);
  else res.end();
}

async function bodyOf<T>(req: IncomingMessage, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const parsed = schema.safeParse(JSON.parse((await readBody(req, 256)) ?? ''));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function handleSocialAppStart(
  deps: SocialDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const origin = trustedOriginOf(req.headers.origin, deps.webOrigin);
    if (origin === null) return send(res, 403);
    const session = await deps.auth.api.getSession({ headers: bearer(req) });
    if (session === null) return send(res, 401);
    if (isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    const body = await bodyOf(req, StartBody);
    if (body === null) return send(res, 400, { error: 'invalid' });
    if (!deps.providers.includes(body.provider)) return send(res, 404);
    const guest = session.user.isAnonymous === true;
    if (
      body.intent === 'signIn' &&
      guest &&
      (await seated(deps, session.user.id, req.headers.authorization))
    ) {
      return send(res, 409, { error: 'inMatch' });
    }
    const id = socialSecret();
    const flow: z.infer<typeof Flow> = {
      userId: session.user.id,
      token: session.session.token,
      guest,
      intent: body.intent,
      origin,
      redirectURI: `${baseOf(req, deps.baseURL)}${CALLBACK_PATH}`,
      codeVerifier: socialSecret() + socialSecret(),
    };
    await put(deps.auth, STATE(id), flow, SOCIAL_TTL_MS, (deps.now ?? Date.now)());
    const google = await googleOf(deps);
    const url = await google.createAuthorizationURL({
      state: STATE_PREFIX + id,
      codeVerifier: flow.codeVerifier,
      redirectURI: flow.redirectURI,
      // Always a choice to make: somebody else's link never passes through a signed-in browser unseen.
      additionalParams: { prompt: 'select_account' },
    });
    return send(res, 200, { url: url.toString() });
  } catch (e) {
    failed(res, 'start', e);
  }
}

export async function handleSocialAppCallback(
  deps: SocialDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'GET') return send(res, 405);
    const now = (deps.now ?? Date.now)();
    const q = new URL(req.url ?? '/', 'http://x').searchParams;
    const id = Secret.safeParse((q.get('state') ?? '').slice(STATE_PREFIX.length));
    const flow = id.success ? await take(deps.auth, STATE(id.data), Flow, now) : null;
    // Without the flow there is no trusted origin to go back to.
    if (flow === null) return send(res, 404);
    const back = (result: string): void =>
      redirect(res, `${flow.origin}${APP_RETURN_PAGE}#${result}`);
    const error = q.get('error');
    if (error !== null) {
      return back(error === 'access_denied' ? 'error=cancelled' : 'error=failed');
    }
    const googleCode = q.get('code');
    if (googleCode === null || googleCode === '') return back('error=failed');
    const code = socialSecret();
    const returned: Returned = { ...flow, googleCode };
    await put(deps.auth, CODE(code), returned, APP_CODE_TTL_MS, now);
    return back(`code=${code}`);
  } catch (e) {
    failed(res, 'callback', e);
  }
}

/** Better Auth's id-token form of `link-social` (on the player's session) or `sign-in/social` (on none). */
async function withIdToken(
  deps: SocialDeps,
  req: IncomingMessage,
  flow: Returned,
): Promise<{ status: number; body: { token?: unknown; code?: unknown; message?: unknown } }> {
  const google = await googleOf(deps);
  const tokens = await google.validateAuthorizationCode({
    code: flow.googleCode,
    codeVerifier: flow.codeVerifier,
    redirectURI: flow.redirectURI,
  });
  if (tokens?.idToken === undefined) throw new Error('no id token');
  const headers = new Headers({ 'content-type': 'application/json', origin: flow.origin });
  const ip = req.headers[CLIENT_IP_HEADER];
  if (typeof ip === 'string') headers.set(CLIENT_IP_HEADER, ip);
  if (flow.intent === 'link') headers.set('authorization', `Bearer ${flow.token}`);
  const r = await deps.auth.handler(
    new Request(
      `${baseOf(req, deps.baseURL)}${AUTH_BASE_PATH}/${flow.intent === 'link' ? 'link-social' : 'sign-in/social'}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          provider: 'google',
          idToken: {
            token: tokens.idToken,
            ...(tokens.accessToken === undefined ? {} : { accessToken: tokens.accessToken }),
          },
        }),
      },
    ),
  );
  return { status: r.status, body: ((await r.json().catch(() => null)) as object | null) ?? {} };
}

async function finish(
  deps: SocialDeps,
  req: IncomingMessage,
  flow: Returned,
): Promise<{ result: SocialResult; token?: string }> {
  if (
    flow.intent === 'signIn' &&
    flow.guest &&
    (await seated(deps, flow.userId, req.headers.authorization))
  ) {
    return { result: 'inMatch' };
  }
  const { status, body } = await withIdToken(deps, req, flow);
  if (flow.intent === 'link') {
    if (status === 200) return { result: 'linked' };
    if (body.code === 'SOCIAL_ACCOUNT_ALREADY_LINKED') {
      return { result: flow.guest ? 'exists' : 'otherAccount' };
    }
  } else {
    if (status === 200 && typeof body.token === 'string') {
      const ctx = await deps.auth.$context;
      const signedIn = await ctx.internalAdapter.findSession(body.token);
      if (signedIn === null) throw new Error('the new session is gone');
      const result = await settleSignIn(deps, { ...flow, provider: 'google' }, signedIn);
      return result === 'signedIn' ? { result, token: body.token } : { result };
    }
    // Sign-up is off, and a same-email account is never linked by a sign-in (D88).
    if (body.message === 'signup disabled' || body.message === 'account not linked') {
      return { result: 'noAccount' };
    }
  }
  console.error('social app claim refused', status, body.code);
  return { result: 'failed' };
}

export async function handleSocialAppClaim(
  deps: SocialDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const session = await deps.auth.api.getSession({ headers: bearer(req) });
    if (session === null) return send(res, 401);
    const body = await bodyOf(req, z.strictObject({ code: Secret }));
    if (body === null) return send(res, 400);
    const flow = await take(deps.auth, CODE(body.code), Returned, (deps.now ?? Date.now)());
    if (flow === null || flow.token !== session.session.token || flow.userId !== session.user.id) {
      return send(res, 404);
    }
    if (isDeleting(session.user)) return send(res, 200, { result: 'failed' });
    // The player may have become an account since the start (another tab): never merge an account.
    const guest = session.user.isAnonymous === true;
    const out = await finish(deps, req, { ...flow, guest });
    if (out.token !== undefined) await keepSessionCookie(deps.auth, req, res, out.token);
    return send(res, 200, out);
  } catch (e) {
    failed(res, 'claim', e);
  }
}
