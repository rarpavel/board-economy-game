/**
 * #237 e2e helpers: the fake provider's test skin and its prices, `logins` in /api/config, and the dev email code
 * route, which is off unless DEV_EMAIL_CODES=1 and answers 404 in production whatever the store.
 */
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { matchMaker, type Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth } from './auth/auth.ts';
import {
  devEmailCodesFromEnv,
  devEmailSender,
  DevEmailCodes,
  handleDevEmailCode,
  loginsOf,
} from './auth/logins.ts';
import { createGameServer } from './server.ts';
import { FakeBillingProvider } from './shop/fake-billing.ts';

const PORT = 21_000 + (process.pid % 1000);
const HOST = `http://127.0.0.1:${PORT}`;
let server: Server;
const codes = new DevEmailCodes();

beforeAll(async () => {
  const auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
    rateLimit: false,
  });
  server = createGameServer({
    auth,
    shopEnabled: true,
    webBilling: new FakeBillingProvider(),
    logins: ['email', 'google'],
    devEmailCodes: codes,
  });
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

function devCall(store: DevEmailCodes | null, nodeEnv: string | undefined, url: string) {
  const req = Readable.from([]);
  Object.assign(req, { method: 'GET', url, headers: {} });
  let status = 0;
  let text = '';
  const res = {
    writeHead(s: number) {
      status = s;
      return this;
    },
    end(chunk?: string) {
      text = chunk ?? '';
    },
  };
  handleDevEmailCode(
    store,
    nodeEnv,
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
  );
  return { status, text };
}

describe('dev email codes (e2e only)', () => {
  it('exist only with DEV_EMAIL_CODES=1 and refuse to boot in production', () => {
    expect(devEmailCodesFromEnv({})).toBeNull();
    expect(devEmailCodesFromEnv({ DEV_EMAIL_CODES: 'true' })).toBeNull();
    expect(devEmailCodesFromEnv({ DEV_EMAIL_CODES: '1' })).toBeInstanceOf(DevEmailCodes);
    expect(() => devEmailCodesFromEnv({ DEV_EMAIL_CODES: '1', NODE_ENV: 'production' })).toThrow(
      /production/,
    );
  });

  it('the route answers 404 in production even with a store; 404 when off or unknown', async () => {
    const store = new DevEmailCodes();
    await devEmailSender(() => undefined, store)('A@example.invalid', '123456', 'sign-in');
    const url = '/dev/last-email-code?email=a%40example.invalid';
    expect(devCall(store, 'production', url).status).toBe(404);
    expect(devCall(null, 'development', url).status).toBe(404);
    expect(
      devCall(store, 'development', '/dev/last-email-code?email=b%40example.invalid').status,
    ).toBe(404);
    expect(devCall(store, 'development', url)).toEqual({ status: 200, text: '{"code":"123456"}' });
  });

  it('is served by the game server', async () => {
    codes.record('e2e@example.invalid', '654321');
    const res = await fetch(`${HOST}/dev/last-email-code?email=e2e%40example.invalid`);
    expect(await res.json()).toEqual({ code: '654321' });
  });
});

describe('logins in /api/config', () => {
  it('email with a sender, providers with keys, in a fixed order', async () => {
    const sender = devEmailSender(() => undefined);
    const key = { clientId: 'i', clientSecret: 's' };
    expect(loginsOf(null, {})).toEqual([]);
    expect(loginsOf(sender, { discord: key, google: key })).toEqual(['email', 'google', 'discord']);
    expect(await (await fetch(`${HOST}/api/config`)).json()).toEqual({
      shopEnabled: true,
      logins: ['email', 'google'],
    });
  });
});

describe('test skin and prices with the fake provider', () => {
  it('skin.test is for sale at t1; waiverRequired follows the country (unknown = true)', async () => {
    const ua = (await (await fetch(`${HOST}/api/shop/prices?country=UA`)).json()) as {
      prices: Record<string, unknown>;
      items: Record<string, string>;
      waiverRequired: boolean;
    };
    expect(ua.items['skin.test']).toBe('t1');
    expect(ua.prices['t1']).toEqual({ amountMinor: 4900, currency: 'UAH', taxIncluded: true });
    expect(ua.waiverRequired).toBe(false);
    const de = (await (await fetch(`${HOST}/api/shop/prices?country=DE`)).json()) as {
      waiverRequired: boolean;
    };
    expect(de.waiverRequired).toBe(true);
    const unknown = (await (await fetch(`${HOST}/api/shop/prices`)).json()) as {
      waiverRequired: boolean;
    };
    expect(unknown.waiverRequired).toBe(true);
  });
});
