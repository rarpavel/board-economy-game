/**
 * Linking an email address to a guest (#109 decision 2, UX v2 §4.3 «Прив'язка входу»), two steps on the guest's
 * bearer session:
 * - `POST /api/account/link-email` `{ email }` sends a 6-digit code to the address. A free address gets a
 *   change-email code (the guest becomes the account, same id); an address that already has an account gets a
 *   sign-in code. The answer is the same either way, so it says nothing about who has an account.
 * - `POST /api/account/link-email/verify` `{ email, otp }`: `{ result: 'linked' }` when the guest now owns the
 *   address; `{ result: 'accountExists' }` when the code is a valid sign-in code of an existing account. The client
 *   then shows «Цей вхід уже має акаунт…» and, on «Продовжити», signs in with `/api/auth/sign-in/email-otp` while the
 *   guest's token is still sent, which merges the guest into that account (auth.ts `onLinkAccount`). Proving the
 *   mailbox with a valid code is what lets the answer reveal that the account exists.
 * Codes: 5 per hour per address and 20 per IP (#70 store), 10 minutes, 5 attempts.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { APIError } from 'better-auth/api';
import { z } from 'zod';
import { otpLimit, type GameAuth } from '../auth/auth.ts';
import { readBody, send } from '../profile.ts';
import { CLIENT_IP_HEADER, type RateLimitStore } from '../rate-limit.ts';
import { isDeleting } from './deleting.ts';
import type { OnLinked } from './linked.ts';

export const LINK_EMAIL_PATH = '/api/account/link-email';
export const LINK_EMAIL_VERIFY_PATH = '/api/account/link-email/verify';

const Email = z.email().max(254);
const StartBody = z.strictObject({ email: Email });
const VerifyBody = z.strictObject({ email: Email, otp: z.string().regex(/^\d{6}$/) });

type Session = NonNullable<Awaited<ReturnType<GameAuth['api']['getSession']>>>;

function headersOf(req: IncomingMessage): Headers {
  const headers = new Headers();
  if (req.headers.authorization !== undefined)
    headers.set('authorization', req.headers.authorization);
  return headers;
}

/** The guest of the request, or the HTTP answer that refuses it. */
async function guestOf(
  auth: GameAuth,
  req: IncomingMessage,
): Promise<Session | { status: number; body?: unknown }> {
  const session = await auth.api.getSession({ headers: headersOf(req) });
  if (session === null) return { status: 401 };
  if (isDeleting(session.user)) return { status: 403, body: { error: 'deleting' } };
  // An account already has its login; adding or changing an address is not part of #109.
  if (session.user.isAnonymous !== true) return { status: 409, body: { error: 'notGuest' } };
  return session;
}

async function jsonBody<T>(req: IncomingMessage, schema: z.ZodType<T>): Promise<T | null> {
  const raw = await readBody(req, 1024);
  if (raw === null) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function accountExists(auth: GameAuth, email: string): Promise<boolean> {
  const ctx = await auth.$context;
  return (await ctx.internalAdapter.findUserByEmail(email)) !== null;
}

function failed(res: ServerResponse, what: string, e: unknown): void {
  if (e instanceof APIError && e.status === 'TOO_MANY_REQUESTS') return send(res, 429);
  console.error(`${what} request failed`, (e as Error).message);
  if (!res.headersSent) send(res, 500);
  else res.end();
}

export async function handleLinkEmail(
  auth: GameAuth,
  limits: RateLimitStore | null,
  enabled: boolean,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (!enabled) return send(res, 404);
    if (req.method !== 'POST') return send(res, 405);
    const guest = await guestOf(auth, req);
    if (!('session' in guest)) return send(res, guest.status, guest.body);
    const body = await jsonBody(req, StartBody);
    if (body === null) return send(res, 400, { error: 'invalid' });
    const email = body.email.toLowerCase();
    if (limits !== null) {
      const ip = (req.headers[CLIENT_IP_HEADER] as string | undefined) ?? 'unknown';
      await otpLimit(limits, email, ip, (await auth.$context).secret);
    }
    if (await accountExists(auth, email)) {
      await auth.api.sendVerificationOTP({ body: { email, type: 'sign-in' } });
    } else {
      await auth.api.requestEmailChangeEmailOTP({
        body: { newEmail: email },
        headers: headersOf(req),
      });
    }
    return send(res, 200, { sent: true });
  } catch (e) {
    failed(res, 'link email', e);
  }
}

export async function handleLinkEmailVerify(
  auth: GameAuth,
  enabled: boolean,
  req: IncomingMessage,
  res: ServerResponse,
  onLinked?: OnLinked,
): Promise<void> {
  try {
    if (!enabled) return send(res, 404);
    if (req.method !== 'POST') return send(res, 405);
    const guest = await guestOf(auth, req);
    if (!('session' in guest)) return send(res, guest.status, guest.body);
    const body = await jsonBody(req, VerifyBody);
    if (body === null) return send(res, 400, { error: 'invalid' });
    const email = body.email.toLowerCase();
    try {
      if (await accountExists(auth, email)) {
        // Checks the code without using it up: the sign-in that merges uses it.
        await auth.api.checkVerificationOTP({ body: { email, type: 'sign-in', otp: body.otp } });
        return send(res, 200, { result: 'accountExists' });
      }
      await auth.api.changeEmailEmailOTP({
        body: { newEmail: email, otp: body.otp },
        headers: headersOf(req),
      });
    } catch (e) {
      // The address got an account between the two steps: start again (the next code is a sign-in code).
      if (e instanceof APIError && e.message === 'Email already in use') {
        return send(res, 409, { error: 'taken' });
      }
      if (e instanceof APIError && e.status !== 'TOO_MANY_REQUESTS' && e.statusCode < 500) {
        return send(res, 400, { error: 'invalidOtp' });
      }
      throw e;
    }
    // The guest owns the address now: it is an account with the same id (seats, ledger, history stay).
    const ctx = await auth.$context;
    await ctx.internalAdapter.updateUser(guest.user.id, {
      isAnonymous: false,
      linkedAt: new Date(),
    });
    onLinked?.(guest.user.id, { method: 'email', merged_guest: false });
    return send(res, 200, { result: 'linked' });
  } catch (e) {
    failed(res, 'link email verify', e);
  }
}
