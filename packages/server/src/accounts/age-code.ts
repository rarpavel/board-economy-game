/**
 * «Вказано не той вік» (DPIA К2, D1080): a guest or a Google player cannot be recognised in a letter, so the game gives
 * the signed-in player a one-use code to put in it, and support finds the profile by that code (support.ts,
 * docs/ops/support.md, template 7). The code changes nothing by itself: a person decides. The answer is the same for
 * every player, so it never tells how the game treats their age.
 * `POST /api/account/age-code` (bearer) → `200 { code, expiresAt }`; a new code cancels the player's previous one.
 * Codes live in `verifications` (deleted a day after expiry, and with the player), the value is the user id.
 */
import { randomInt, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ROOM_CODE_ALPHABET } from '@rollisle/protocol';
import { and, eq, gt, inArray, like } from 'drizzle-orm';
import type { GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { users, verifications } from '../db/schema.ts';
import { metrics } from '../metrics.ts';
import { send } from '../profile.ts';
import type { RateLimitStore } from '../rate-limit.ts';
import type { Tx } from './delete.ts';
import { isDeleting } from './deleting.ts';

export const AGE_CODE_PATH = '/api/account/age-code';
/** Support answers in about 3 days (docs/ops/support.md); after a week the player asks for a new code. */
export const AGE_CODE_TTL_MS = 7 * 24 * 60 * 60_000;
export const AGE_CODES_PER_USER = { windowMs: 60 * 60_000, max: 5 } as const;
const CODE_LENGTH = 8;
const PREFIX = 'age-code:';
const CODE = new RegExp(`^AGE-[${ROOM_CODE_ALPHABET}]{${CODE_LENGTH}}$`);

export function newAgeCode(random: (n: number) => number = randomInt): string {
  let code = 'AGE-';
  for (let i = 0; i < CODE_LENGTH; i++)
    code += ROOM_CODE_ALPHABET[random(ROOM_CODE_ALPHABET.length)];
  return code;
}

/** What the operator pasted from the letter as a code, or null when it cannot be one. */
export function ageCodeOf(input: string): string | null {
  const code = input.trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

export async function dropAgeCodes(tx: Tx, userIds: readonly string[]): Promise<void> {
  await tx
    .delete(verifications)
    .where(
      and(like(verifications.identifier, `${PREFIX}%`), inArray(verifications.value, [...userIds])),
    );
}

export async function createAgeCode(
  db: Db,
  userId: string,
  now: Date,
): Promise<{ readonly code: string; readonly expiresAt: Date } | null> {
  const code = newAgeCode();
  const expiresAt = new Date(now.getTime() + AGE_CODE_TTL_MS);
  return db.transaction(async (tx) => {
    // Locked: two asks at once leave one code, and a player deleted meanwhile leaves none.
    const [u] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for('update');
    if (u === undefined) return null;
    await dropAgeCodes(tx, [userId]);
    await tx
      .insert(verifications)
      .values({ id: randomUUID(), identifier: `${PREFIX}${code}`, value: userId, expiresAt });
    return { code, expiresAt };
  });
}

/** The player a live code belongs to; the code stays until the age is corrected (`dropAgeCodes`). */
export async function userOfAgeCode(db: Db | Tx, code: string, now: Date): Promise<string | null> {
  const [row] = await db
    .select({ userId: verifications.value })
    .from(verifications)
    .where(and(eq(verifications.identifier, `${PREFIX}${code}`), gt(verifications.expiresAt, now)));
  return row?.userId ?? null;
}

export async function handleAgeCode(
  auth: GameAuth,
  db: Db,
  limits: RateLimitStore | null,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (req.method !== 'POST') return send(res, 405);
    const headers = new Headers();
    if (req.headers.authorization !== undefined)
      headers.set('authorization', req.headers.authorization);
    const session = await auth.api.getSession({ headers });
    if (session === null) return send(res, 401);
    if (isDeleting(session.user)) return send(res, 403, { error: 'deleting' });
    if (limits !== null) {
      const r = await limits.hit(
        `age-code:${session.user.id}`,
        AGE_CODES_PER_USER.windowMs,
        AGE_CODES_PER_USER.max,
        Date.now(),
      );
      if (!r.allowed) {
        metrics.rateLimited.inc('ageCode');
        return send(res, 429, { retryAfterMs: r.retryAfterMs });
      }
    }
    const made = await createAgeCode(db, session.user.id, new Date());
    if (made === null) return send(res, 401);
    res.setHeader('cache-control', 'no-store');
    return send(res, 200, { code: made.code, expiresAt: made.expiresAt.toISOString() });
  } catch (e) {
    console.error('age code request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
