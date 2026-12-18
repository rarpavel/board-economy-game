/** Spec 121 decision 1: `isMinor` at the month boundary and the policy values; `GET /api/me` carries flags only. */
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { handleMe } from '../profile.ts';
import { ADULT_POLICY, isMinor, MINOR_POLICY, minorPolicy } from './minor.ts';

// `minor_until` is a date column: the first day of the month after the 18th birthday month, compared in UTC.
const UNTIL = new Date('2029-04-01T00:00:00Z');

describe('isMinor and minorPolicy (D191)', () => {
  it('the boundary is midnight UTC of minor_until (2029-03-31 23:59 Kyiv is still minor)', () => {
    const user = { minorUntil: UNTIL };
    // 23:59 Kyiv (UTC+3 in summer time) = 20:59 UTC on 31 March.
    expect(isMinor(user, new Date('2029-03-31T20:59:00Z'))).toBe(true);
    expect(isMinor(user, new Date('2029-03-31T23:59:59Z'))).toBe(true);
    expect(isMinor(user, new Date('2029-04-01T00:00:00Z'))).toBe(false);
    expect(isMinor({ minorUntil: '2029-04-01' }, new Date('2029-03-31T12:00:00Z'))).toBe(true);
    expect(isMinor({ minorUntil: null }, new Date('2029-03-31T12:00:00Z'))).toBe(false);
    expect(isMinor({}, new Date('2029-03-31T12:00:00Z'))).toBe(false);
  });

  it('minors get the conservative values; adults the normal ones; the switch follows the date', () => {
    expect(MINOR_POLICY).toEqual({
      pushAutoAsk: false,
      analyticsDefault: 'off',
      purchaseOfferInResults: false,
      purchaseAllowed: false,
      onlineStatus: 'off-locked',
      nudges: false,
      breakReminderMin: 90,
    });
    expect(ADULT_POLICY).toMatchObject({
      pushAutoAsk: true,
      analyticsDefault: 'off',
      purchaseOfferInResults: true,
      purchaseAllowed: true,
      onlineStatus: 'user',
      nudges: true,
      breakReminderMin: null,
    });
    expect(minorPolicy({ minorUntil: UNTIL }, new Date('2029-03-01T00:00:00Z'))).toBe(MINOR_POLICY);
    expect(minorPolicy({ minorUntil: UNTIL }, UNTIL)).toBe(ADULT_POLICY);
  });
});

async function me(user: Record<string, unknown> | null, method = 'GET') {
  const auth = {
    api: { getSession: () => Promise.resolve(user === null ? null : { user }) },
  } as unknown as GameAuth;
  const req = Readable.from([]);
  Object.assign(req, { method, url: '/api/me', headers: { authorization: 'Bearer x' } });
  let status = 0;
  let text = '';
  const res = {
    headersSent: false,
    writeHead(s: number) {
      status = s;
      return this;
    },
    end(chunk?: string) {
      text = chunk ?? '';
    },
  };
  await handleMe(auth, req as unknown as IncomingMessage, res as unknown as ServerResponse);
  return { status, text };
}

describe('GET /api/me (decision 1)', () => {
  it('answers only the policy flags: no minor_until, age or birth fields', async () => {
    const minor = await me({
      id: 'u1',
      minorUntil: new Date('2099-01-01T00:00:00Z'),
      email: 'x@example.invalid',
      nick: 'Оля',
    });
    expect(minor.status).toBe(200);
    expect(JSON.parse(minor.text)).toEqual({ policy: MINOR_POLICY });
    expect(minor.text).not.toMatch(/minor_?until|birth|age"|2099|email|Оля/i);
    expect(JSON.parse((await me({ id: 'u2', minorUntil: null })).text)).toEqual({
      policy: ADULT_POLICY,
    });
  });

  it('no session 401; only GET', async () => {
    expect((await me(null)).status).toBe(401);
    expect((await me({ id: 'u1' }, 'POST')).status).toBe(405);
  });
});
