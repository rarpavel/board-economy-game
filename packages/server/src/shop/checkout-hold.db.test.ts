/** #237 decision 7: the purchase route reports a new web checkout to the registry, and its webhook the end. */
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { catalogueOf, SHOP_ITEMS, type ShopItem } from './catalogue.ts';
import { CheckoutRegistry } from './checkout-registry.ts';
import { FakeBillingProvider } from './fake-billing.ts';
import { handleShop, type ShopDeps } from './http.ts';

const T0 = new Date('2027-03-01T12:00:00Z');
const PAID: ShopItem = { id: 'skin.test-paid', class: 'skin', free: false, price: { tier: 't1' } };
const catalogue = catalogueOf([...SHOP_ITEMS, PAID]);

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function call(deps: Partial<ShopDeps>, method: string, url: string, body?: unknown) {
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
      auth: null as unknown as GameAuth,
      db: h.db,
      catalogue,
      shopEnabled: true,
      providers: [],
      now: () => T0,
      ...deps,
    },
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
  );
  return {
    status,
    json: text.startsWith('{') ? (JSON.parse(text) as Record<string, string>) : null,
  };
}

describe('checkout registry wiring', () => {
  it.each(['pay', 'fail', 'cancel'])('opened by the purchase, closed by %s', async (action) => {
    const id = randomUUID();
    await h.db.insert(users).values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p' });
    const user = { id, isAnonymous: false };
    const auth = {
      api: { getSession: () => Promise.resolve({ user }) },
    } as unknown as GameAuth;
    const web = new FakeBillingProvider();
    const checkouts = new CheckoutRegistry();
    const r = await call({ auth, web, checkouts }, 'POST', '/api/purchases', {
      itemId: PAID.id,
      platform: 'web',
      country: 'UA',
    });
    expect(r.status).toBe(200);
    expect(checkouts.holdsUntil(id, T0.getTime())).not.toBeNull();
    const sessionId = (r.json?.['redirectUrl'] ?? '').split('/').pop() ?? '';
    expect(
      (await call({ web, checkouts }, 'POST', `/dev/fake-checkout/${sessionId}/${action}`)).status,
    ).toBe(303);
    expect(checkouts.isOpen(id)).toBe(false);
  });
});
