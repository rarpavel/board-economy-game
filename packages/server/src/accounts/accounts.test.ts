/** #109 part 1: delete account (guest at once, account after 7 days, cancel), refusals while deleting, time zone. */
import { matchMaker, type Server } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTH_BASE_PATH, createAuth, seatUserOfToken, type GameAuth } from '../auth/auth.ts';
import { PROFILE_NICK_PATH } from '../auth/nick-edit.ts';
import { PROFILE_BOT_LEVEL_PATH } from '../profile.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { MatchRoom } from '../match-room.ts';
import { createGameServer, MATCH_ROOM } from '../server.ts';
import {
  ACCOUNT_DELETE_CANCEL_PATH,
  ACCOUNT_DELETE_PATH,
  PROFILE_TIME_ZONE_PATH,
} from './account-http.ts';
import { effectiveTimeZone, nextLocalMonday, validTimeZone } from './time-zone.ts';

const PORT = 34_000 + (process.pid % 1000);
const ROOT = `http://127.0.0.1:${PORT}`;
const IP_HEADER = 'x-test-client-ip';
const SECRET = 'test-secret-0123456789-abcdefghijklmnop';

let server: Server;
let auth: GameAuth;
let n = 0;

async function signIn(body: unknown = {}): Promise<{ token: string; userId: string }> {
  const res = await fetch(`${ROOT}${AUTH_BASE_PATH}/sign-in/anonymous`, {
    method: 'POST',
    headers: { [IP_HEADER]: `203.0.113.${++n}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  const json = (await res.json()) as { token: string; user: { id: string } };
  return { token: json.token, userId: json.user.id };
}

const call = (method: string, path: string, token: string, body?: unknown): Promise<Response> =>
  fetch(`${ROOT}${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

async function user(id: string): Promise<Record<string, unknown> | null> {
  const ctx = await auth.$context;
  return (await ctx.internalAdapter.findUserById(id)) as Record<string, unknown> | null;
}

/** An account (not a guest) with a fresh session, as #109 part 2 will create by a linked login. */
async function account(): Promise<{ token: string; userId: string }> {
  const g = await signIn();
  const ctx = await auth.$context;
  await ctx.internalAdapter.updateUser(g.userId, { isAnonymous: false });
  return g;
}

beforeAll(async () => {
  const limits = new MemoryRateLimitStore();
  auth = createAuth({ secret: SECRET, db: null, webOrigin: null, limits });
  MatchRoom.auth = auth;
  server = createGameServer({ auth, webOrigin: null, ipPolicy: { header: IP_HEADER }, limits });
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.auth = null;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

describe('delete account (#109 decision 5)', () => {
  it('a guest is deleted at once, its session with it', async () => {
    const g = await signIn();
    const r = await call('POST', ACCOUNT_DELETE_PATH, g.token);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ deleted: 'now' });
    expect(await user(g.userId)).toBeNull();
    expect(await seatUserOfToken(auth, g.token)).toBeNull();
  });

  it('an account is scheduled 7 days on, signed out, refused everywhere, and can cancel', async () => {
    const a = await account();
    const before = Date.now();
    const r = await call('POST', ACCOUNT_DELETE_PATH, a.token);
    expect(r.status).toBe(200);
    const body = (await r.json()) as { deleted: string; deletionAt: string };
    expect(body.deleted).toBe('scheduled');
    const at = new Date(body.deletionAt).getTime();
    expect(at - before).toBeGreaterThanOrEqual(7 * 86_400_000 - 1000);
    expect(at - before).toBeLessThanOrEqual(7 * 86_400_000 + 5000);
    // Every session is gone.
    expect((await call('POST', ACCOUNT_DELETE_CANCEL_PATH, a.token)).status).toBe(401);

    // A new sign-in during the 7 days (part 2's login) may only cancel.
    const ctx = await auth.$context;
    const session = await ctx.internalAdapter.createSession(a.userId);
    const t = session.token;
    expect(await seatUserOfToken(auth, t)).toBeNull();
    expect((await call('POST', PROFILE_NICK_PATH, t, { reroll: true })).status).toBe(403);
    expect((await call('GET', PROFILE_BOT_LEVEL_PATH, t)).status).toBe(403);
    expect((await call('PUT', PROFILE_TIME_ZONE_PATH, t, { timeZone: 'UTC' })).status).toBe(403);
    expect((await call('POST', ACCOUNT_DELETE_PATH, t)).status).toBe(403);

    const c = await call('POST', ACCOUNT_DELETE_CANCEL_PATH, t);
    expect(c.status).toBe(200);
    expect((await user(a.userId))?.['deletionAt'] ?? null).toBeNull();
    expect((await seatUserOfToken(auth, t))?.id).toBe(a.userId);
  });

  it('an account needs a session under 10 minutes old', async () => {
    const a = await account();
    const ctx = await auth.$context;
    const sessions = await ctx.internalAdapter.listSessions(a.userId);
    const s = sessions[0];
    if (s === undefined) throw new Error('no session');
    await ctx.internalAdapter.updateSession(s.token, {
      createdAt: new Date(Date.now() - 11 * 60_000),
    });
    const r = await call('POST', ACCOUNT_DELETE_PATH, a.token);
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: 'reauth' });
    expect((await user(a.userId))?.['deletionAt'] ?? null).toBeNull();
  });

  it('a player in a waiting room is told to leave it first (409)', async () => {
    const g = await signIn();
    const c = new Client(ROOT);
    c.auth.token = g.token;
    const room = await c.create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 });
    const r = await call('POST', ACCOUNT_DELETE_PATH, g.token);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: 'inMatch' });
    expect(await user(g.userId)).not.toBeNull();
    await room.leave();
    for (
      let i = 0;
      i < 100 && (await call('POST', ACCOUNT_DELETE_PATH, g.token)).status === 409;
      i++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(await user(g.userId)).toBeNull();
  });

  it('needs a session and POST', async () => {
    expect((await call('POST', ACCOUNT_DELETE_PATH, 'nope')).status).toBe(401);
    const g = await signIn();
    expect((await call('GET', ACCOUNT_DELETE_PATH, g.token)).status).toBe(405);
  });
});

describe('time zone (#109 decision 6, D184)', () => {
  it('comes from the sign-in when it is a known zone, else Europe/Kyiv', async () => {
    const ny = await signIn({ timeZone: 'America/New_York' });
    expect((await user(ny.userId))?.['timeZone']).toBe('America/New_York');
    const bad = await signIn({ timeZone: 'Mars/Olympus' });
    expect((await user(bad.userId))?.['timeZone']).toBe('Europe/Kyiv');
    const none = await signIn();
    expect((await user(none.userId))?.['timeZone']).toBe('Europe/Kyiv');
  });

  it('a change applies from the next local Monday; a second one within 30 days is 429', async () => {
    const g = await signIn({ timeZone: 'Europe/Kyiv' });
    const r = await call('PUT', PROFILE_TIME_ZONE_PATH, g.token, { timeZone: 'Asia/Tokyo' });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { timeZone: string; next: string; from: string };
    expect(body.timeZone).toBe('Europe/Kyiv');
    expect(body.next).toBe('Asia/Tokyo');
    expect(new Date(body.from).getTime()).toBe(
      nextLocalMonday(new Date(), 'Europe/Kyiv').getTime(),
    );

    const again = await call('PUT', PROFILE_TIME_ZONE_PATH, g.token, { timeZone: 'UTC' });
    expect(again.status).toBe(429);
    const wait = ((await again.json()) as { retryAfterMs: number }).retryAfterMs;
    expect(wait).toBeGreaterThan(29 * 86_400_000);

    expect(
      (await call('PUT', PROFILE_TIME_ZONE_PATH, g.token, { timeZone: 'Nowhere/X' })).status,
    ).toBe(400);
    // Asking for the zone that already counts drops the pending change.
    const back = await call('PUT', PROFILE_TIME_ZONE_PATH, g.token, { timeZone: 'Europe/Kyiv' });
    expect(back.status).toBe(200);
    expect((await user(g.userId))?.['timeZoneNext'] ?? null).toBeNull();
  });

  it('next local Monday 00:00, across DST and from a Monday', () => {
    // Wed 17.12.2026 12:00 UTC = 14:00 Kyiv (UTC+2) → Mon 21.12 00:00 Kyiv = 20.12 22:00 UTC.
    expect(nextLocalMonday(new Date('2026-12-17T12:00:00Z'), 'Europe/Kyiv').toISOString()).toBe(
      '2026-12-20T22:00:00.000Z',
    );
    // A Monday morning counts to the next Monday.
    expect(nextLocalMonday(new Date('2026-12-21T08:00:00Z'), 'Europe/Kyiv').toISOString()).toBe(
      '2026-12-27T22:00:00.000Z',
    );
    // Sat 28.03.2026: Kyiv moves to UTC+3 on Sun 29.03, so Mon 30.03 00:00 = 29.03 21:00 UTC.
    expect(nextLocalMonday(new Date('2026-03-28T12:00:00Z'), 'Europe/Kyiv').toISOString()).toBe(
      '2026-03-29T21:00:00.000Z',
    );
    expect(
      nextLocalMonday(new Date('2026-12-17T12:00:00Z'), 'America/New_York').toISOString(),
    ).toBe('2026-12-21T05:00:00.000Z');
  });

  it('the pending zone counts from its Monday', () => {
    const at = new Date('2026-12-20T22:00:00Z');
    const row = { timeZone: 'Europe/Kyiv', timeZoneNext: 'Asia/Tokyo', timeZoneNextAt: at };
    expect(effectiveTimeZone(row, new Date(at.getTime() - 1))).toBe('Europe/Kyiv');
    expect(effectiveTimeZone(row, at)).toBe('Asia/Tokyo');
    expect(validTimeZone('UTC')).toBe('UTC');
    expect(validTimeZone('Europe/Kyiv')).toBe('Europe/Kyiv');
    expect(validTimeZone('europe/kyiv')).toBe('Europe/Kyiv');
    for (const bad of [5, '+02:00', 'Mars/Olympus', '../etc', ''])
      expect(validTimeZone(bad)).toBeNull();
  });
});
