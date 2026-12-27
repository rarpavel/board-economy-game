/**
 * Spec §25 З331: the session cookie of the playtest site (page and server on one address, deploy/playtest/Caddyfile)
 * is what brings a player back when the browser wiped localStorage but kept cookies (З330, client net/guest.ts).
 * Better Auth sets it on its own sign-ins; the game's own sign-ins outside Better Auth (moving a session by code,
 * a provider's sign-in handed over by code) set the same signed cookie here. Cross-site (another WEB_ORIGIN) the
 * browser ignores it, as Better Auth's own.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { GameAuth } from './auth.ts';
import { signToken } from './previous-secret.ts';

/** `Set-Cookie` of the session `token`, signed and with the attributes of Better Auth's own session cookie. */
export async function sessionCookie(auth: GameAuth, token: string): Promise<string> {
  const ctx = await auth.$context;
  const c = ctx.authCookies.sessionToken;
  const a = c.attributes;
  const value = encodeURIComponent(`${token}.${signToken(ctx.secret, token)}`);
  return [
    `${c.name}=${value}`,
    `Max-Age=${ctx.sessionConfig.expiresIn}`,
    `Path=${a.path ?? '/'}`,
    ...(a.secure === true ? ['Secure'] : []),
    ...(a.httpOnly === true ? ['HttpOnly'] : []),
    ...(typeof a.sameSite === 'string' ? [`SameSite=${a.sameSite}`] : []),
  ].join('; ');
}

/**
 * A request of the page on this server's own address (the browser's `Origin` names the `Host` it called). Only then
 * does a sign-in leave its cookie: a form on another site that claims somebody's code must not plant that session in
 * the player's browser.
 */
export function fromOwnPage(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  return typeof origin === 'string' && sameHost(origin, req.headers.host ?? null);
}

/** `origin` (an `Origin` header) names `host`; false for `null` and anything unparsable. */
export function sameHost(origin: string, host: string | null): boolean {
  if (host === null) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Sets the session cookie on `res` for a request of the page on this address (see `fromOwnPage`). */
export async function keepSessionCookie(
  auth: GameAuth,
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
): Promise<void> {
  if (fromOwnPage(req)) res.setHeader('set-cookie', await sessionCookie(auth, token));
}
