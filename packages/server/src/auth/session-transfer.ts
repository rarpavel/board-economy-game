/**
 * Moving a guest session to another browser (spec #94 decision 6, D131): an in-app browser cannot hand its token
 * to the system browser, so the player gets a short code.
 * - `POST /api/session/transfer` (bearer) → `200 { code, expiresAt }`: 6 characters of ROOM_CODE_ALPHABET, valid
 *   10 minutes, one use; a new code cancels the user's previous one; 5 codes per user in 10 minutes.
 * - `POST /api/session/claim` `{ code }` (no auth) → `200 { token }`: a new session of the same user; the session
 *   that made the code is revoked and must still be signed in. `400` malformed, `404` unknown, used, expired or
 *   its session gone, `429 { retryAfterMs }` after 5 attempts per client IP in 10 minutes, or for everyone after
 *   200 failed claims in 10 minutes.
 * Codes live in Better Auth's `verifications` table and are consumed atomically (`consumeVerificationValue`).
 */
import { isDeleting } from '../accounts/deleting.ts';
import { randomInt } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ROOM_CODE_ALPHABET } from '@rollisle/protocol';
import { z } from 'zod';
import { metrics } from '../metrics.ts';
import { readBody, send } from '../profile.ts';
import { CLIENT_IP_HEADER, isLoopback, type RateLimitStore } from '../rate-limit.ts';
import type { GameAuth } from './auth.ts';
import { keepSessionCookie } from './session-cookie.ts';

export const SESSION_TRANSFER_PATH = '/api/session/transfer';
export const SESSION_CLAIM_PATH = '/api/session/claim';
export const TRANSFER_CODE_LENGTH = 6;
export const TRANSFER_TTL_MS = 10 * 60_000;
export const CLAIM_ATTEMPTS = { windowMs: 10 * 60_000, max: 5 } as const;
export const CLAIM_FAILURES_GLOBAL = { windowMs: 10 * 60_000, max: 200 } as const;
export const TRANSFERS_PER_USER = { windowMs: 10 * 60_000, max: 5 } as const;
const GLOBAL_FAIL_KEY = 'claim-fail:all';

const IDENTIFIER = (code: string): string => `session-transfer:${code}`;
/** The user's live code, so a new one cancels it. */
const USER_IDENTIFIER = (userId: string): string => `session-transfer-user:${userId}`;
const Code = z
  .string()
  .length(TRANSFER_CODE_LENGTH)
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]+$`));
const ClaimBody = z.strictObject({ code: z.string().max(32) });
const Stored = z.object({ userId: z.string(), token: z.string() });

export function newTransferCode(random: (n: number) => number = randomInt): string {
  let code = '';
  for (let i = 0; i < TRANSFER_CODE_LENGTH; i++)
    code += ROOM_CODE_ALPHABET[random(ROOM_CODE_ALPHABET.length)];
  return code;
}

function bearer(req: IncomingMessage): Headers {
  const headers = new Headers();
  if (req.headers.authorization !== undefined)
    headers.set('authorization', req.headers.authorization);
  return headers;
}

export async function handleSessionTransfer(
  auth: GameAuth,
  limits: RateLimitStore | null,
  req: IncomingMessage,
  res: ServerResponse,
  now: () => number = Date.now,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const session = await auth.api.getSession({ headers: bearer(req) });
    if (session === null) return send(res, 401);
    if (isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    const userId = session.user.id;
    if (limits !== null) {
      const r = await limits.hit(
        `transfer:${userId}`,
        TRANSFERS_PER_USER.windowMs,
        TRANSFERS_PER_USER.max,
        now(),
      );
      if (!r.allowed) return send(res, 429, { retryAfterMs: r.retryAfterMs });
    }
    const ctx = await auth.$context;
    // One live code per user: a new code cancels the previous one.
    const previous = await ctx.internalAdapter.findVerificationValue(USER_IDENTIFIER(userId));
    if (previous !== null) {
      await ctx.internalAdapter.deleteVerificationByIdentifier(IDENTIFIER(previous.value));
      await ctx.internalAdapter.deleteVerificationByIdentifier(USER_IDENTIFIER(userId));
    }
    const expiresAt = new Date(now() + TRANSFER_TTL_MS);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newTransferCode();
      const taken = await ctx.internalAdapter.findVerificationValue(IDENTIFIER(code));
      if (taken !== null && taken.expiresAt.getTime() > now()) continue;
      if (taken !== null) {
        await ctx.internalAdapter.deleteVerificationByIdentifier(IDENTIFIER(code));
      }
      await ctx.internalAdapter.createVerificationValue({
        identifier: IDENTIFIER(code),
        value: JSON.stringify({ userId, token: session.session.token }),
        expiresAt,
      });
      await ctx.internalAdapter.createVerificationValue({
        identifier: USER_IDENTIFIER(userId),
        value: code,
        expiresAt,
      });
      return send(res, 200, { code, expiresAt: expiresAt.toISOString() });
    }
    return send(res, 503);
  } catch (e) {
    console.error('session transfer failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}

export async function handleSessionClaim(
  auth: GameAuth,
  limits: RateLimitStore | null,
  req: IncomingMessage,
  res: ServerResponse,
  now: () => number = Date.now,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const ip = (req.headers[CLIENT_IP_HEADER] as string | undefined) ?? 'unknown';
    if (limits !== null) {
      // 25^6 codes: besides 5 tries per address, failed claims of everyone together are capped, so guessing from
      // many addresses stays bounded.
      const all = await limits.peek(
        GLOBAL_FAIL_KEY,
        CLAIM_FAILURES_GLOBAL.windowMs,
        CLAIM_FAILURES_GLOBAL.max,
        now(),
      );
      const mine = isLoopback(ip)
        ? { allowed: true, retryAfterMs: 0 }
        : await limits.hit(`claim:${ip}`, CLAIM_ATTEMPTS.windowMs, CLAIM_ATTEMPTS.max, now());
      const blocked = !all.allowed ? all : !mine.allowed ? mine : null;
      if (blocked !== null) {
        metrics.rateLimited.inc('sessionClaim');
        return send(res, 429, { retryAfterMs: blocked.retryAfterMs });
      }
    }
    const miss = async (): Promise<void> => {
      if (limits !== null) {
        await limits.hit(
          GLOBAL_FAIL_KEY,
          CLAIM_FAILURES_GLOBAL.windowMs,
          CLAIM_FAILURES_GLOBAL.max,
          now(),
        );
      }
      send(res, 404);
    };
    const raw = await readBody(req, 256);
    if (raw === null) return send(res, 413);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return send(res, 400);
    }
    const body = ClaimBody.safeParse(json);
    if (!body.success) return send(res, 400);
    const code = Code.safeParse(body.data.code.trim().toUpperCase());
    if (!code.success) return miss();
    const ctx = await auth.$context;
    const v = await ctx.internalAdapter.consumeVerificationValue(IDENTIFIER(code.data));
    if (v === null || v.expiresAt.getTime() <= now()) return miss();
    const stored = Stored.safeParse(JSON.parse(v.value));
    if (!stored.success) return miss();
    await ctx.internalAdapter.deleteVerificationByIdentifier(USER_IDENTIFIER(stored.data.userId));
    // The device that made the code must still be signed in: a code outlives neither sign-out nor another claim.
    const old = await ctx.internalAdapter.findSession(stored.data.token);
    if (
      old === null ||
      old.session.userId !== stored.data.userId ||
      old.session.expiresAt.getTime() <= now()
    ) {
      return miss();
    }
    const session = await ctx.internalAdapter.createSession(stored.data.userId);
    // #109: a moved session keeps the age of the sign-in it came from, so a transfer never counts as a fresh login.
    await ctx.internalAdapter.updateSession(session.token, { createdAt: old.session.createdAt });
    // D87: one device per guest; the old device's token stops working.
    await ctx.internalAdapter.deleteSession(stored.data.token);
    // З331: the new browser keeps the cookie too, so a later wipe of its localStorage does not lose the player.
    await keepSessionCookie(auth, req, res, session.token);
    return send(res, 200, { token: session.token });
  } catch (e) {
    console.error('session claim failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
