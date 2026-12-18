/** #119 decision 3 without a database: the config flag and the purchase route's refusals. */
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import type { BillingProvider } from './billing.ts';
import { shopEnabledFromEnv } from './billing.ts';
import { catalogueOf, SHOP_ITEMS, type ShopItem } from './catalogue.ts';
import { handleShop, type ShopDeps } from './http.ts';

const PAID: ShopItem = { id: 'skin.test-paid', class: 'skin', free: false, price: { tier: 't1' } };
const catalogue = catalogueOf([...SHOP_ITEMS, PAID]);

function authAs(user: Record<string, unknown> | null): GameAuth {
  return {
    api: { getSession: () => Promise.resolve(user === null ? null : { user }) },
  } as unknown as GameAuth;
}

async function call(
  deps: Partial<ShopDeps>,
  method: string,
  url: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: { authorization: 'Bearer x' } });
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
  await handleShop(
    {
      auth: authAs({ id: 'u1', isAnonymous: false }),
      db: null,
      catalogue,
      shopEnabled: false,
      providers: [],
      ...deps,
    },
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
  );
  return { status, json: text === '' ? null : JSON.parse(text) };
}

const buy = { itemId: PAID.id, platform: 'web' };

describe('shop flag (decision 3)', () => {
  it('SHOP_ENABLED is off unless exactly "true"', () => {
    expect(shopEnabledFromEnv({})).toBe(false);
    expect(shopEnabledFromEnv({ SHOP_ENABLED: '1' })).toBe(false);
    expect(shopEnabledFromEnv({ SHOP_ENABLED: 'true' })).toBe(true);
  });

  it('GET /api/config answers the flag without a session', async () => {
    expect(await call({ auth: authAs(null) }, 'GET', '/api/config')).toEqual({
      status: 200,
      json: { shopEnabled: false },
    });
    expect((await call({ shopEnabled: true }, 'GET', '/api/config')).json).toEqual({
      shopEnabled: true,
    });
  });

  it('purchases: flag off 404, guest 403 needs_account, no provider 503', async () => {
    expect((await call({}, 'POST', '/api/purchases', buy)).status).toBe(404);
    const guest = await call(
      { shopEnabled: true, auth: authAs({ id: 'g', isAnonymous: true }) },
      'POST',
      '/api/purchases',
      buy,
    );
    expect(guest).toEqual({ status: 403, json: { error: 'needs_account' } });
    expect(await call({ shopEnabled: true }, 'POST', '/api/purchases', buy)).toEqual({
      status: 503,
      json: { error: 'no_provider' },
    });
  });

  it('purchases: free or unknown items are not for sale; a bad body is 400; no session 401', async () => {
    const on = { shopEnabled: true };
    expect(
      (await call(on, 'POST', '/api/purchases', { itemId: 'skin.ua', platform: 'web' })).status,
    ).toBe(404);
    expect((await call(on, 'POST', '/api/purchases', { itemId: 'x' })).status).toBe(400);
    expect((await call({ ...on, auth: authAs(null) }, 'POST', '/api/purchases', buy)).status).toBe(
      401,
    );
  });

  it('a registered provider is not reached for a guest', async () => {
    let called = false;
    const provider: BillingProvider = {
      platform: 'web',
      checkout: () => {
        called = true;
        return Promise.resolve({ url: 'https://pay.invalid' });
      },
    };
    await call(
      { shopEnabled: true, providers: [provider], auth: authAs({ id: 'g', isAnonymous: true }) },
      'POST',
      '/api/purchases',
      buy,
    );
    expect(called).toBe(false);
  });
});
