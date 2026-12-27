/**
 * Network audit r7 M2 (spec §25 З393): during a rollout a match plays on the old slot while new requests reach the new
 * one, so a guest could delete the profile (or merge it into an account) from a second tab and leave the seat to
 * nobody. The new slot now asks the others (`GET /api/me/seat`) before a deletion, a social sign-in start and a merging
 * sign-in. One process here: the peer answer is a fake `seatElsewhere`, and `/api/me/seat` is checked on its own.
 */
import { createServer } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_DELETE_PATH } from '../accounts/account-http.ts';
import {
  signInGuest,
  start,
  startHarness,
  testSocialLogins,
} from '../accounts/social-harness.test-util.ts';
import { createAuth, type GameAuth } from '../auth/auth.ts';
import { MatchRoom } from '../match-room.ts';
import { ME_SEAT_PATH } from '../profile.ts';
import { createGameServer, MATCH_ROOM } from '../server.ts';
import { FORWARDED_HEADER } from './routing.ts';
import { slotOptions } from './slot-options.ts';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

/** Who the fake other slot says holds a seat there (by authorization header). */
const elsewhere = new Set<string>();
const seatElsewhere = (authorization: string): Promise<boolean> =>
  Promise.resolve(elsewhere.has(authorization));

let auth: GameAuth;
let server: Server;
let base = '';

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
    rateLimit: false,
    socialLogins: testSocialLogins,
    holdsSeat: (id) => [...MatchRoom.live].some((r) => r.holdsSeat(id)),
    seatElsewhere,
  });
  MatchRoom.auth = auth;
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = createGameServer({ auth, seatElsewhere });
  await server.listen(port);
});

afterAll(async () => {
  MatchRoom.auth = null;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

afterEach(() => elsewhere.clear());

const bearer = (token: string): string => `Bearer ${token}`;

function mySeat(token: string): Promise<Response> {
  return fetch(`${base}${ME_SEAT_PATH}`, { headers: { authorization: bearer(token) } });
}

function del(token: string): Promise<Response> {
  return fetch(`${base}${ACCOUNT_DELETE_PATH}`, {
    method: 'POST',
    headers: { authorization: bearer(token) },
  });
}

describe('GET /api/me/seat (the question the other slot asks)', () => {
  it('answers from the rooms of this process: no seat, then a seat in a waiting room', async () => {
    expect((await fetch(`${base}${ME_SEAT_PATH}`)).status).toBe(401);
    const g = await signInGuest(base);
    expect(await (await mySeat(g.token)).json()).toEqual({ holds: false });
    const c = new Client(base);
    c.auth.token = g.token;
    const room = await c.create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 });
    room.reconnection.enabled = false;
    expect(await (await mySeat(g.token)).json()).toEqual({ holds: true });
    await room.leave();
  });
});

describe('a seat on the other slot (network audit r7 M2)', () => {
  it('refuses deleting a guest with 409 inMatch; without it the guest is deleted', async () => {
    const g = await signInGuest(base);
    elsewhere.add(bearer(g.token));
    const res = await del(g.token);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'inMatch' });
    elsewhere.clear();
    const ok = await del(g.token);
    expect(ok.status).toBe(200);
  });

  it('refuses a merging sign-in of the guest (409 inMatch)', async () => {
    const g = await signInGuest(base);
    elsewhere.add(bearer(g.token));
    const res = await fetch(`${base}/api/auth/sign-in/social`, {
      method: 'POST',
      headers: { authorization: bearer(g.token), 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'google', idToken: { token: 'x' } }),
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { message: string }).message).toBe('inMatch');
  });

  it('refuses starting a browser sign-in of the guest, but not a link', async () => {
    const h = await startHarness(auth, {
      db: null,
      webOrigin: null,
      baseURL: null,
      providers: ['google'],
      holdsSeat: () => false,
      seatElsewhere,
    });
    try {
      const g = await signInGuest(h.base);
      elsewhere.add(bearer(g.token));
      const res = await start(h.base, g.token, {
        provider: 'google',
        intent: 'signIn',
        popup: false,
      });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: 'inMatch' });
      expect(
        (await start(h.base, g.token, { provider: 'google', intent: 'link', popup: false })).status,
      ).toBe(200);
    } finally {
      await h.close();
    }
  });
});

describe('slotOptions.seatElsewhere', () => {
  const env = { db: null, self: 'server-a', internalToken: null, port: 2567 } as const;

  it('is off without other slots', () => {
    expect(slotOptions({ ...env, peers: null }).seatElsewhere).toBeNull();
    expect(slotOptions({ ...env, peers: 'server-a' }).seatElsewhere).toBeNull();
    expect(
      slotOptions({ ...env, self: null, peers: 'server-a,server-b' }).seatElsewhere,
    ).toBeNull();
  });

  it('asks the other slot with the session, marked as forwarded', async () => {
    const asked: { url: string; headers: Headers }[] = [];
    const fetchFn: typeof fetch = (input, init) => {
      asked.push({ url: String(input), headers: new Headers(init?.headers) });
      return Promise.resolve(Response.json({ holds: true }));
    };
    const s = slotOptions({ ...env, peers: 'server-a,server-b', fetchFn });
    expect(await s.seatElsewhere?.('Bearer t')).toBe(true);
    expect(asked.map((a) => a.url)).toEqual([`http://server-b:2567${ME_SEAT_PATH}`]);
    expect(asked[0]?.headers.get('authorization')).toBe('Bearer t');
    expect(asked[0]?.headers.get(FORWARDED_HEADER)).toBe('1');
  });

  it('a peer that holds nothing, refuses or does not answer is no seat', async () => {
    for (const answer of [
      () => Promise.resolve(Response.json({ holds: false })),
      () => Promise.resolve(new Response(null, { status: 401 })),
      () => Promise.reject(new Error('down')),
    ]) {
      const s = slotOptions({ ...env, peers: 'server-a,server-b', fetchFn: answer });
      expect(await s.seatElsewhere?.('Bearer t')).toBe(false);
    }
  });
});
