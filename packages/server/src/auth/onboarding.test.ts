/** #94 decisions 3, 5, 6: minorUntil at sign-in, nick reroll and edit, session transfer by code. */
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { createGameServer } from '../server.ts';
import { AUTH_BASE_PATH, createAuth, minorUntilOf, type GameAuth } from './auth.ts';
import { checkNick, NICK_CHANGES, PROFILE_NICK_PATH } from './nick-edit.ts';
import {
  CLAIM_ATTEMPTS,
  newTransferCode,
  SESSION_CLAIM_PATH,
  SESSION_TRANSFER_PATH,
} from './session-transfer.ts';

const PORT = 33_000 + (process.pid % 1000);
const ROOT = `http://127.0.0.1:${PORT}`;
const IP_HEADER = 'x-test-client-ip';
const SECRET = 'test-secret-0123456789-abcdefghijklmnop';

let server: Server;
let auth: GameAuth;
let n = 0;
const freshIp = (): string => `203.0.113.${++n}`;

async function signIn(body?: unknown): Promise<{ status: number; token: string; userId: string }> {
  const res = await fetch(`${ROOT}${AUTH_BASE_PATH}/sign-in/anonymous`, {
    method: 'POST',
    headers: { [IP_HEADER]: freshIp(), 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const json = (await res.json().catch(() => ({}))) as { token?: string; user?: { id: string } };
  return { status: res.status, token: json.token ?? '', userId: json.user?.id ?? '' };
}

const post = (path: string, body: unknown, token?: string, ip = freshIp()): Promise<Response> =>
  fetch(`${ROOT}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [IP_HEADER]: ip,
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });

async function userOf(id: string): Promise<Record<string, unknown> | null> {
  const ctx = await auth.$context;
  return (await ctx.internalAdapter.findUserById(id)) as Record<string, unknown> | null;
}

beforeAll(async () => {
  const limits = new MemoryRateLimitStore();
  auth = createAuth({ secret: SECRET, db: null, webOrigin: null, limits });
  server = createGameServer({ auth, webOrigin: null, ipPolicy: { header: IP_HEADER }, limits });
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

describe('minorUntil (#94 decision 3)', () => {
  const now = new Date('2026-12-17T12:00:00Z');
  it('accepts the first of a month within 5 years and a month, refuses anything else', () => {
    expect(minorUntilOf({}, now)).toBeNull();
    expect(minorUntilOf({ minorUntil: null }, now)).toBeNull();
    expect(minorUntilOf({ minorUntil: '2027-01-01' }, now)).toEqual(
      new Date('2027-01-01T00:00:00Z'),
    );
    expect(minorUntilOf({ minorUntil: '2032-01-01' }, now)).toEqual(
      new Date('2032-01-01T00:00:00Z'),
    );
    expect(minorUntilOf({ minorUntil: '2032-02-01' }, now)).toBe('invalid');
    expect(minorUntilOf({ minorUntil: '2026-12-01' }, now)).toBe('invalid');
    expect(minorUntilOf({ minorUntil: '2028-05-15' }, now)).toBe('invalid');
    expect(minorUntilOf({ minorUntil: '2028-13-01' }, now)).toBe('invalid');
    expect(minorUntilOf({ minorUntil: 20280101 }, now)).toBe('invalid');
  });

  it('a 13–17 sign-in stores minor_until; an adult sign-in stores nothing; a bad value is 400', async () => {
    const year = new Date().getUTCFullYear() + 2;
    const minor = await signIn({ minorUntil: `${year}-03-01` });
    expect(minor.status).toBe(200);
    expect((await userOf(minor.userId))?.['minorUntil']).toEqual(new Date(Date.UTC(year, 2, 1)));
    const adult = await signIn();
    expect(adult.status).toBe(200);
    expect((await userOf(adult.userId))?.['minorUntil'] ?? null).toBeNull();
    expect((await signIn({ minorUntil: '1990-01-01' })).status).toBe(400);
  });
});

describe('nick (#94 decision 5)', () => {
  it('checkNick: length, characters, spaces, denylist', () => {
    expect(checkNick('  Тарас  Бульба ')).toEqual({ ok: true, nick: 'Тарас Бульба' });
    expect(checkNick("O'Neil-2")).toEqual({ ok: true, nick: "O'Neil-2" });
    expect(checkNick('Мʼята')).toEqual({ ok: true, nick: 'Мʼята' });
    expect(checkNick('x'.repeat(16)).ok).toBe(true);
    expect(checkNick('x'.repeat(17))).toEqual({ ok: false, error: 'invalid' });
    expect(checkNick('   ')).toEqual({ ok: false, error: 'invalid' });
    expect(checkNick('--')).toEqual({ ok: false, error: 'invalid' });
    expect(checkNick('a<b>')).toEqual({ ok: false, error: 'invalid' });
    expect(checkNick('emoji🙂')).toEqual({ ok: false, error: 'invalid' });
  });

  it('look-alikes, fullwidth forms and invisible fillers do not get around the checks', async () => {
    const { readDenylist } = await import('./nick.ts');
    const { NICK_NOUNS_EN, NICK_NOUNS_UK } = await import('./nick-nouns.ts');
    expect(checkNick('ㅤㅤ')).toEqual({ ok: false, error: 'invalid' });
    expect(checkNick('Тарас\u3164')).toEqual({ ok: false, error: 'invalid' });
    expect(checkNick('xуй')).toEqual({ ok: false, error: 'denied' });
    expect(checkNick('ｘｙй')).toEqual({ ok: false, error: 'denied' });
    const number = readDenylist().find((e) => /^\d{4}$/.test(e));
    if (number !== undefined) {
      const wide = [...number].map((d) => String.fromCodePoint(0xff10 + Number(d))).join('');
      expect(checkNick(`Кіт ${wide}`)).toEqual({ ok: false, error: 'denied' });
    }
    // Decomposed «й» is the same letter after normalisation.
    expect(checkNick('Гаи\u0306')).toEqual({ ok: true, nick: 'Гай' });
    // The generated nicks' nouns all pass (no false positives from look-alike folding).
    for (const noun of [...NICK_NOUNS_UK, ...NICK_NOUNS_EN])
      expect(checkNick(noun).ok, noun).toBe(true);
  });

  it('every non-numeric denylist entry is refused, also split by spaces or hyphens', async () => {
    const { readDenylist } = await import('./nick.ts');
    const words = readDenylist().filter((e) => !/^\d+$/.test(e) && [...e].length <= 14);
    expect(words.length).toBeGreaterThan(0);
    for (const w of words.slice(0, 50)) {
      expect(checkNick(w).ok, w).toBe(false);
      const split = [...w].join('-').slice(0, 16);
      if ([...w].length <= 8) expect(checkNick(split).ok, split).toBe(false);
    }
  });

  it('reroll and set over HTTP; 401 without a session; 400 with a reason', async () => {
    const g = await signIn();
    const reroll = await post(PROFILE_NICK_PATH, { reroll: true }, g.token);
    expect(reroll.status).toBe(200);
    const rerolled = ((await reroll.json()) as { nick: string }).nick;
    expect(rerolled).toMatch(/^[\p{L}]+ \d{4}$/u);
    const set = await post(PROFILE_NICK_PATH, { nick: ' Козак  Мамай ' }, g.token);
    expect(await set.json()).toEqual({ nick: 'Козак Мамай' });
    expect((await userOf(g.userId))?.['nick']).toBe('Козак Мамай');
    expect((await userOf(g.userId))?.['name']).toBe('Козак Мамай');
    expect((await post(PROFILE_NICK_PATH, { nick: 'x'.repeat(17) }, g.token)).status).toBe(400);
    expect((await post(PROFILE_NICK_PATH, { nick: 'a', extra: 1 }, g.token)).status).toBe(400);
    expect((await post(PROFILE_NICK_PATH, { reroll: true })).status).toBe(401);
  });

  it(`${NICK_CHANGES.max} changes per hour per user, then 429`, async () => {
    const g = await signIn();
    for (let i = 0; i < NICK_CHANGES.max; i++) {
      expect((await post(PROFILE_NICK_PATH, { reroll: true }, g.token)).status).toBe(200);
    }
    const r = await post(PROFILE_NICK_PATH, { reroll: true }, g.token);
    expect(r.status).toBe(429);
    expect(((await r.json()) as { retryAfterMs: number }).retryAfterMs).toBeGreaterThan(0);
  });
});

describe('session transfer (#94 decision 6)', () => {
  it('codes are 6 characters of the room code alphabet', () => {
    for (let i = 0; i < 50; i++)
      expect(newTransferCode()).toMatch(/^[ABCDEFGHJKMNPQRTUWXY34679]{6}$/);
  });

  it('transfer → claim gives a token of the same user and revokes the old one; the code works once', async () => {
    const g = await signIn();
    const t = await post(SESSION_TRANSFER_PATH, {}, g.token);
    expect(t.status).toBe(200);
    const { code, expiresAt } = (await t.json()) as { code: string; expiresAt: string };
    expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(9 * 60_000);

    const c = await post(SESSION_CLAIM_PATH, { code: code.toLowerCase() });
    expect(c.status).toBe(200);
    const { token } = (await c.json()) as { token: string };
    const session = await auth.api.getSession({
      headers: new Headers({ authorization: `Bearer ${token}` }),
    });
    expect(session?.user.id).toBe(g.userId);
    const old = await auth.api.getSession({
      headers: new Headers({ authorization: `Bearer ${g.token}` }),
    });
    expect(old).toBeNull();

    expect((await post(SESSION_CLAIM_PATH, { code })).status).toBe(404);
  });

  it('a new code cancels the previous one; a code of a signed-out session is dead', async () => {
    const g = await signIn();
    const first = (
      (await (await post(SESSION_TRANSFER_PATH, {}, g.token)).json()) as { code: string }
    ).code;
    const second = (
      (await (await post(SESSION_TRANSFER_PATH, {}, g.token)).json()) as { code: string }
    ).code;
    expect((await post(SESSION_CLAIM_PATH, { code: first })).status).toBe(404);
    const g2 = await signIn();
    const code = (
      (await (await post(SESSION_TRANSFER_PATH, {}, g2.token)).json()) as { code: string }
    ).code;
    await fetch(`${ROOT}${AUTH_BASE_PATH}/sign-out`, {
      method: 'POST',
      headers: { authorization: `Bearer ${g2.token}`, [IP_HEADER]: freshIp() },
    });
    expect((await post(SESSION_CLAIM_PATH, { code })).status).toBe(404);
    expect((await post(SESSION_CLAIM_PATH, { code: second })).status).toBe(200);
  });

  it('an expired, unknown or malformed code is refused; transfer needs a session', async () => {
    expect((await post(SESSION_TRANSFER_PATH, {})).status).toBe(401);
    expect((await post(SESSION_CLAIM_PATH, { code: 'AAAAAA' })).status).toBe(404);
    expect((await post(SESSION_CLAIM_PATH, { code: 'O0O0O0' })).status).toBe(404);
    expect((await post(SESSION_CLAIM_PATH, { nope: 1 })).status).toBe(400);
    const g = await signIn();
    const ctx = await auth.$context;
    await ctx.internalAdapter.createVerificationValue({
      identifier: 'session-transfer:BBBBBB',
      value: JSON.stringify({ userId: g.userId, token: g.token }),
      expiresAt: new Date(Date.now() - 1),
    });
    expect((await post(SESSION_CLAIM_PATH, { code: 'BBBBBB' })).status).toBe(404);
    // The expired code revoked nothing.
    const still = await auth.api.getSession({
      headers: new Headers({ authorization: `Bearer ${g.token}` }),
    });
    expect(still?.user.id).toBe(g.userId);
  });

  it(`${CLAIM_ATTEMPTS.max} claim attempts per IP in 10 minutes, then 429`, async () => {
    const ip = freshIp();
    for (let i = 0; i < CLAIM_ATTEMPTS.max; i++) {
      expect((await post(SESSION_CLAIM_PATH, { code: 'AAAAAA' }, undefined, ip)).status).toBe(404);
    }
    expect((await post(SESSION_CLAIM_PATH, { code: 'AAAAAA' }, undefined, ip)).status).toBe(429);
    expect((await post(SESSION_CLAIM_PATH, { code: 'AAAAAA' })).status).toBe(404);
  });
});
