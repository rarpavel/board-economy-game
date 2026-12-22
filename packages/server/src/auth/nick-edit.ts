/**
 * Nick step of onboarding (spec #94 decision 5; D31, D173): `POST /api/profile/nick` with `{ reroll: true }` draws a
 * new generated nick, with `{ nick }` sets a typed one (1–16 characters after trim and collapsing spaces; letters,
 * digits, space, hyphen, apostrophe; not on the #69 denylist, not our names or a staff role). Answers `200 { nick }`, `400 { error: 'invalid' |
 * 'denied' }`, `401`, `429 { retryAfterMs }`. 20 requests per hour per user, valid or not (#70 storage).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDeleting } from '../accounts/deleting.ts';
import { z } from 'zod';
import { metrics } from '../metrics.ts';
import { readBody, send } from '../profile.ts';
import type { RateLimitStore } from '../rate-limit.ts';
import type { GameAuth } from './auth.ts';
import { generateNick, MAX_NICK_LENGTH, nickLocale, readDenylist } from './nick.ts';

export const PROFILE_NICK_PATH = '/api/profile/nick';
export const NICK_CHANGES = { windowMs: 60 * 60_000, max: 20 } as const;

const Body = z.union([
  z.strictObject({ reroll: z.literal(true) }),
  z.strictObject({ nick: z.string().max(200) }),
]);

/** Cyrillic letters that look like Latin ones fold to the Latin letter, on both sides of the comparison. */
const LOOKALIKES: Readonly<Record<string, string>> = {
  а: 'a',
  в: 'b',
  е: 'e',
  ё: 'e',
  є: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  ї: 'i',
};

/** NFKC, lowercase, letters and digits only, look-alikes folded: «Б-л_я», «ｘуй» and «xуй» compare as the entry. */
function fold(s: string): string {
  return [
    ...s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, ''),
  ]
    .map((c) => LOOKALIKES[c] ?? c)
    .join('');
}

const DENYLIST = readDenylist();
const DENIED_WORDS = DENYLIST.filter((e) => !/^\d+$/.test(e)).map((w) => fold(w));
const DENIED_NUMBERS = DENYLIST.filter((e) => /^\d{4}$/.test(e));

/** Our names: no nick may contain them (a player passing as the game or the studio). */
const RESERVED_NAMES = ['rollisle', 'ralevio'].map((w) => fold(w));
/** Staff roles: refused as the whole nick, digits aside («Admin», «Підтримка 2»), not inside other words. */
const RESERVED_ROLES = [
  'admin',
  'administrator',
  'support',
  'moderator',
  'mod',
  'staff',
  'official',
  'адмін',
  'адміністратор',
  'підтримка',
  'модератор',
  'офіційний',
].map((w) => fold(w));

/** Hangul fillers are letters that draw nothing. */
const INVISIBLE = /[\u115F\u1160\u3164\uFFA0]/u;

/** Apostrophes: ASCII, typographic and the Ukrainian modifier letter. */
const ALLOWED = /^[\p{L}\p{N} '’ʼ-]+$/u;

export type NickCheck =
  | { readonly ok: true; readonly nick: string }
  | { readonly ok: false; readonly error: 'invalid' | 'denied' };

export function checkNick(raw: string): NickCheck {
  const nick = raw.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  const length = [...nick].length;
  if (length < 1 || length > MAX_NICK_LENGTH || !ALLOWED.test(nick))
    return { ok: false, error: 'invalid' };
  if (!/[\p{L}\p{N}]/u.test(nick) || INVISIBLE.test(nick)) return { ok: false, error: 'invalid' };
  const folded = fold(nick);
  if (DENIED_WORDS.some((w) => w !== '' && folded.includes(w)))
    return { ok: false, error: 'denied' };
  if (DENIED_NUMBERS.some((n) => nick.includes(n))) return { ok: false, error: 'denied' };
  if (RESERVED_NAMES.some((w) => folded.includes(w))) return { ok: false, error: 'denied' };
  if (RESERVED_ROLES.includes(folded.replace(/\p{N}/gu, ''))) return { ok: false, error: 'denied' };
  return { ok: true, nick };
}

/** Handles one request to PROFILE_NICK_PATH. Never throws. */
export async function handleNick(
  auth: GameAuth,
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
    // Counted before validation, so the denylist cannot be probed without limit.
    if (limits !== null) {
      const r = await limits.hit(
        `nick:${session.user.id}`,
        NICK_CHANGES.windowMs,
        NICK_CHANGES.max,
        Date.now(),
      );
      if (!r.allowed) {
        metrics.rateLimited.inc('nick');
        return send(res, 429, { retryAfterMs: r.retryAfterMs });
      }
    }
    const raw = await readBody(req, 1024);
    if (raw === null) return send(res, 413);
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return send(res, 400, { error: 'invalid' });
    }
    const body = Body.safeParse(json);
    if (!body.success) return send(res, 400, { error: 'invalid' });
    let nick: string;
    if ('reroll' in body.data) {
      nick = generateNick(nickLocale(req.headers['accept-language']));
    } else {
      const c = checkNick(body.data.nick);
      if (!c.ok) return send(res, 400, { error: c.error });
      nick = c.nick;
    }
    const ctx = await auth.$context;
    // A guest's display name is its nick (D31).
    await ctx.internalAdapter.updateUser(session.user.id, { nick, name: nick });
    return send(res, 200, { nick });
  } catch (e) {
    console.error('nick request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
