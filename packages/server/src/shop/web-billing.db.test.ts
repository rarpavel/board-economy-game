/**
 * #237 (spec 129 part A) on Postgres through the HTTP handler: every status of `POST /api/purchases`, the waiver and
 * its evidence, the webhook (signature, idempotency, grant once, refund revokes and keeps the row), the fake page,
 * the waiting-screen status, analytics, and account deletion.
 */
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { billingEvents, checkouts, entitlements, users } from '../db/schema.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import type { Analytics } from '../analytics/analytics.ts';
import { catalogueOf, SHOP_ITEMS, type ShopItem } from './catalogue.ts';
import { grant, owns } from './entitlements.ts';
import { FAKE_SIGNATURE_HEADER, FakeBillingProvider } from './fake-billing.ts';
import { handleShop, type ShopDeps } from './http.ts';
import { applyBillingEvent } from './purchases.ts';

const T0 = new Date('2027-03-01T12:00:00Z');
const PAID: ShopItem = { id: 'skin.test-paid', class: 'skin', free: false, price: { tier: 't3' } };
const catalogue = catalogueOf([...SHOP_ITEMS, PAID]);
const ORIGIN = 'https://app.invalid';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

interface Person {
  id: string;
  isAnonymous: boolean;
  minorUntil?: Date | null;
}

async function person(opts: { anonymous?: boolean; minor?: boolean } = {}): Promise<Person> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: opts.anonymous ?? false,
  });
  return {
    id,
    isAnonymous: opts.anonymous ?? false,
    minorUntil: opts.minor === true ? new Date('2030-01-01T00:00:00Z') : null,
  };
}

const authAs = (user: Person | null): GameAuth =>
  ({
    api: { getSession: () => Promise.resolve(user === null ? null : { user }) },
  }) as unknown as GameAuth;

interface Answer {
  status: number;
  json: unknown;
  headers: Record<string, string>;
  text: string;
}

async function call(
  deps: Partial<ShopDeps>,
  method: string,
  url: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Answer> {
  const raw =
    body === undefined ? [] : [Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body))];
  const req = Readable.from(raw);
  Object.assign(req, { method, url, headers: { authorization: 'Bearer x', ...headers } });
  const out: Answer = { status: 0, json: null, headers: {}, text: '' };
  const res = {
    headersSent: false,
    writeHead(s: number, hs?: Record<string, string>) {
      out.status = s;
      out.headers = hs ?? {};
      return this;
    },
    end(chunk?: string) {
      out.text = chunk ?? '';
    },
  };
  await handleShop(
    {
      auth: authAs(null),
      db: h.db,
      catalogue,
      shopEnabled: true,
      providers: [],
      webOrigin: ORIGIN,
      now: () => T0,
      ...deps,
    },
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
  );
  if (out.text !== '' && out.headers['content-type'] === 'application/json')
    out.json = JSON.parse(out.text);
  return out;
}

const buy = (extra: Record<string, unknown> = {}) => ({
  itemId: PAID.id,
  platform: 'web',
  ...extra,
});

async function startPurchase(fake: FakeBillingProvider, p: Person, country = 'UA') {
  const r = await call({ web: fake, auth: authAs(p) }, 'POST', '/api/purchases', buy({ country }));
  expect(r.status).toBe(200);
  const { checkoutId, redirectUrl } = r.json as { checkoutId: string; redirectUrl: string };
  const sessionId = redirectUrl.split('/').pop() ?? '';
  return { checkoutId, sessionId };
}

const press = (fake: FakeBillingProvider, sessionId: string, action: string) =>
  call({ web: fake }, 'POST', `/dev/fake-checkout/${sessionId}/${action}`);

async function checkoutRow(id: string) {
  const [row] = await h.db.select().from(checkouts).where(eq(checkouts.id, id));
  return row;
}

describe('POST /api/purchases (decision 4)', () => {
  it('flag off 404, guest 403, no web provider 503, owned 409, minor 403, waiver 422', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const as = (u: Person) => ({ web: fake, auth: authAs(u) });
    expect(
      (await call({ ...as(p), shopEnabled: false }, 'POST', '/api/purchases', buy())).status,
    ).toBe(404);
    const guest = await person({ anonymous: true });
    expect(await call(as(guest), 'POST', '/api/purchases', buy())).toMatchObject({
      status: 403,
      json: { error: 'needs_account' },
    });
    expect(
      await call({ auth: authAs(p), web: null }, 'POST', '/api/purchases', buy({ country: 'UA' })),
    ).toMatchObject({ status: 503, json: { error: 'no_provider' } });
    const minor = await person({ minor: true });
    expect(await call(as(minor), 'POST', '/api/purchases', buy({ country: 'UA' }))).toMatchObject({
      status: 403,
      json: { error: 'not_allowed' },
    });
    const owner = await person();
    await grant(
      h.db,
      { userId: owner.id, itemId: PAID.id, source: 'grant', platform: 'server' },
      T0,
    );
    expect(await call(as(owner), 'POST', '/api/purchases', buy({ country: 'UA' }))).toMatchObject({
      status: 409,
      json: { error: 'owned' },
    });
    expect(await call(as(p), 'POST', '/api/purchases', buy({ country: 'DE' }))).toMatchObject({
      status: 422,
      json: { error: 'waiver_required' },
    });
    expect((await call(as(p), 'POST', '/api/purchases', buy({ country: 'de' }))).status).toBe(400);
  });

  it('waiver: EU, UK, unknown and Cloudflare XX need it; a non-EU country does not; evidence is stored', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const as = { web: fake, auth: authAs(p) };
    for (const country of ['DE', 'GB', 'XX', null, undefined]) {
      const extra = country === undefined ? {} : { country };
      const refused = await call(as, 'POST', '/api/purchases', buy(extra));
      expect(refused.status, String(country)).toBe(422);
    }
    const eu = await call(
      as,
      'POST',
      '/api/purchases',
      buy({ country: 'PL', waiverAccepted: true }),
    );
    expect(eu.status).toBe(200);
    const { checkoutId, redirectUrl } = eu.json as { checkoutId: string; redirectUrl: string };
    expect(redirectUrl).toMatch(/^\/dev\/fake-checkout\/fs_/);
    expect(await checkoutRow(checkoutId)).toMatchObject({
      userId: p.id,
      itemId: PAID.id,
      provider: 'fake',
      status: 'open',
      country: 'PL',
      waiverShown: true,
      waiverAcceptedAt: T0,
      closedAt: null,
    });
    const ua = await call(as, 'POST', '/api/purchases', buy({ country: 'UA' }));
    expect(ua.status).toBe(200);
    expect(await checkoutRow((ua.json as { checkoutId: string }).checkoutId)).toMatchObject({
      country: 'UA',
      waiverShown: false,
      waiverAcceptedAt: null,
    });
    const unknown = await call(as, 'POST', '/api/purchases', buy({ waiverAccepted: true }));
    expect(await checkoutRow((unknown.json as { checkoutId: string }).checkoutId)).toMatchObject({
      country: null,
      waiverShown: true,
    });
    const sessionId = redirectUrl.split('/').pop() ?? '';
    expect(fake.returnUrlOf(sessionId)).toBe(`${ORIGIN}/shop/checkout/${checkoutId}`);
  });
});

describe('webhook (decisions 3–4)', () => {
  it('a bad signature is 400 and changes nothing; another provider name is 404', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const { checkoutId, sessionId } = await startPurchase(fake, p);
    const hook = fake.webhookFor(sessionId, 'pay');
    if (hook === null) throw new Error('no hook');
    const bad = await call({ web: fake }, 'POST', '/api/billing/fake/webhook', hook.rawBody, {
      [FAKE_SIGNATURE_HEADER]: '0'.repeat(64),
    });
    expect(bad.status).toBe(400);
    expect((await checkoutRow(checkoutId))?.status).toBe('open');
    expect(await owns(h.db, catalogue, p.id, PAID.id)).toBe(false);
    expect(
      (await call({ web: fake }, 'POST', '/api/billing/paddle/webhook', hook.rawBody, hook.headers))
        .status,
    ).toBe(404);
    expect(
      (await call({ web: null }, 'POST', '/api/billing/fake/webhook', hook.rawBody, hook.headers))
        .status,
    ).toBe(404);
    // A signed event over the real route (raw body) grants; the same event again has no second effect.
    const ok = await call(
      { web: fake },
      'POST',
      '/api/billing/fake/webhook',
      hook.rawBody,
      hook.headers,
    );
    expect(ok.status).toBe(200);
    expect(await owns(h.db, catalogue, p.id, PAID.id)).toBe(true);
    const again = await call(
      { web: fake },
      'POST',
      '/api/billing/fake/webhook',
      hook.rawBody,
      hook.headers,
    );
    expect(again.status).toBe(200);
    const rows = await h.db.select().from(entitlements).where(eq(entitlements.userId, p.id));
    expect(rows).toHaveLength(1);
  });

  it('the webhook works with the shop flag off (refunds keep arriving)', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const { sessionId } = await startPurchase(fake, p);
    const hook = fake.webhookFor(sessionId, 'pay');
    if (hook === null) throw new Error('no hook');
    const r = await call(
      { web: fake, shopEnabled: false },
      'POST',
      '/api/billing/fake/webhook',
      hook.rawBody,
      hook.headers,
    );
    expect(r.status).toBe(200);
    expect(await owns(h.db, catalogue, p.id, PAID.id)).toBe(true);
  });

  it('pay twice grants once; refund revokes and keeps the row; a pay after the refund does not grant again', async () => {
    const fake = new FakeBillingProvider();
    const tracked: string[] = [];
    const analytics: Analytics = {
      track: (userId, name, props) => {
        tracked.push(`${userId}:${name}:${JSON.stringify(props)}`);
        return Promise.resolve();
      },
      pid: () => '',
    };
    const p = await person();
    const { checkoutId, sessionId } = await startPurchase(fake, p);
    const pay = await call({ web: fake, analytics }, 'POST', `/dev/fake-checkout/${sessionId}/pay`);
    expect(pay.status).toBe(303);
    expect(pay.headers['location']).toBe(`${ORIGIN}/shop/checkout/${checkoutId}`);
    expect(await checkoutRow(checkoutId)).toMatchObject({ status: 'paid', closedAt: T0 });
    expect((await press(fake, sessionId, 'pay')).status).toBe(303);
    const granted = await h.db.select().from(entitlements).where(eq(entitlements.userId, p.id));
    expect(granted).toEqual([
      expect.objectContaining({
        itemId: PAID.id,
        source: 'purchase',
        platform: 'web',
        transactionId: `ft_${sessionId.slice(3)}`,
        status: 'active',
      }),
    ]);
    const statusView = await call({ auth: authAs(p) }, 'GET', `/api/purchases/${checkoutId}`);
    expect(statusView).toMatchObject({ status: 200, json: { status: 'paid', itemId: PAID.id } });

    expect(
      (await call({ web: fake, analytics }, 'POST', `/dev/fake-checkout/${sessionId}/refund`))
        .status,
    ).toBe(303);
    const after = await h.db.select().from(entitlements).where(eq(entitlements.userId, p.id));
    expect(after).toEqual([
      expect.objectContaining({ status: 'revoked', revokeReason: 'refunded', revokedAt: T0 }),
    ]);
    expect(await owns(h.db, catalogue, p.id, PAID.id)).toBe(false);
    await press(fake, sessionId, 'pay');
    expect(await owns(h.db, catalogue, p.id, PAID.id)).toBe(false);
    const props = JSON.stringify({ sku: PAID.id, store: 'web', price_tier: 't3' });
    expect(tracked).toEqual([`${p.id}:purchase:${props}`, `${p.id}:refund:${props}`]);
  });

  it('the same event id twice is one row and the second answers duplicate', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const { sessionId } = await startPurchase(fake, p);
    const event = {
      eventId: `fe_${randomUUID()}`,
      kind: 'failed' as const,
      sessionId,
      transactionId: null,
    };
    expect((await applyBillingEvent(h.db, 'fake', event, T0)).result).toBe('closed');
    expect((await applyBillingEvent(h.db, 'fake', event, T0)).result).toBe('duplicate');
    const rows = await h.db
      .select()
      .from(billingEvents)
      .where(eq(billingEvents.eventId, event.eventId));
    expect(rows).toHaveLength(1);
  });

  it('paying for an item already owned keeps the transaction as a revoked row', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const first = await startPurchase(fake, p);
    const second = await startPurchase(fake, p);
    await press(fake, first.sessionId, 'pay');
    await press(fake, second.sessionId, 'pay');
    const rows = await h.db.select().from(entitlements).where(eq(entitlements.userId, p.id));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.transactionId === `ft_${second.sessionId.slice(3)}`)).toMatchObject({
      status: 'revoked',
      revokeReason: 'duplicate_purchase',
    });
    expect(await owns(h.db, catalogue, p.id, PAID.id)).toBe(true);
    expect((await checkoutRow(second.checkoutId))?.status).toBe('paid');
  });

  it('a raw body that is not valid UTF-8 is verified over its exact bytes', async () => {
    const fake = new FakeBillingProvider();
    const raw = Buffer.from([0x7b, 0xff, 0x7d]);
    const r = await call({ web: fake }, 'POST', '/api/billing/fake/webhook', raw, {
      [FAKE_SIGNATURE_HEADER]: '0'.repeat(64),
    });
    expect(r.status).toBe(400);
  });

  it('fail and cancel close an open checkout only; a late pay after fail still grants', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const failed = await startPurchase(fake, p);
    await press(fake, failed.sessionId, 'fail');
    expect(await checkoutRow(failed.checkoutId)).toMatchObject({ status: 'failed', closedAt: T0 });
    await press(fake, failed.sessionId, 'cancel');
    expect((await checkoutRow(failed.checkoutId))?.status).toBe('failed');
    await press(fake, failed.sessionId, 'pay');
    expect((await checkoutRow(failed.checkoutId))?.status).toBe('paid');
    expect(await owns(h.db, catalogue, p.id, PAID.id)).toBe(true);

    const q = await person();
    const cancelled = await startPurchase(fake, q);
    await press(fake, cancelled.sessionId, 'cancel');
    expect((await checkoutRow(cancelled.checkoutId))?.status).toBe('cancelled');
    expect(await owns(h.db, catalogue, q.id, PAID.id)).toBe(false);
  });

  it('an event for a session with no checkout is recorded with no effect', async () => {
    const fake = new FakeBillingProvider();
    // A session of the provider that never became a checkout row.
    const { sessionId } = await fake.createCheckout({
      userId: 'x',
      itemId: PAID.id,
      priceTier: 't3',
      country: null,
      locale: 'uk',
      returnUrl: '/',
    });
    const hook = fake.webhookFor(sessionId, 'pay');
    if (hook === null) throw new Error('no hook');
    const r = await call(
      { web: fake },
      'POST',
      '/api/billing/fake/webhook',
      hook.rawBody,
      hook.headers,
    );
    expect(r.status).toBe(200);
    const eventId = (JSON.parse(hook.rawBody.toString('utf8')) as { eventId: string }).eventId;
    const [ev] = await h.db.select().from(billingEvents).where(eq(billingEvents.eventId, eventId));
    expect(ev).toMatchObject({ provider: 'fake', kind: 'paid' });
    const rows = await h.db
      .select()
      .from(entitlements)
      .where(eq(entitlements.transactionId, `ft_${sessionId.slice(3)}`));
    expect(rows).toEqual([]);
  });
});

describe('fake page, status and prices', () => {
  it('the page is served only for the fake provider and known sessions', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const { sessionId } = await startPurchase(fake, p);
    const page = await call({ web: fake }, 'GET', `/dev/fake-checkout/${sessionId}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('data-testid="fake-pay"');
    expect((await call({ web: null }, 'GET', `/dev/fake-checkout/${sessionId}`)).status).toBe(404);
    expect((await call({ web: fake }, 'GET', '/dev/fake-checkout/<script>')).status).toBe(404);
    expect(
      (await call({ web: fake }, 'POST', `/dev/fake-checkout/${sessionId}/steal`)).status,
    ).toBe(404);
    expect((await call({ web: fake }, 'GET', `/dev/fake-checkout/${sessionId}/pay`)).status).toBe(
      404,
    );
  });

  it('GET /api/purchases/{id} answers only the buyer', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const q = await person();
    const { checkoutId } = await startPurchase(fake, p);
    expect(await call({ auth: authAs(p) }, 'GET', `/api/purchases/${checkoutId}`)).toMatchObject({
      status: 200,
      json: { status: 'open', itemId: PAID.id },
    });
    expect((await call({ auth: authAs(q) }, 'GET', `/api/purchases/${checkoutId}`)).status).toBe(
      404,
    );
    expect((await call({ auth: authAs(p) }, 'GET', '/api/purchases/not-a-uuid')).status).toBe(404);
    expect((await call({ auth: authAs(null) }, 'GET', `/api/purchases/${checkoutId}`)).status).toBe(
      401,
    );
    expect(
      (await call({ auth: authAs(p), shopEnabled: false }, 'GET', `/api/purchases/${checkoutId}`))
        .status,
    ).toBe(404);
  });

  it('GET /api/shop/prices: by country, no session needed; flag off 404; no provider 503', async () => {
    const fake = new FakeBillingProvider();
    const ua = await call({ web: fake }, 'GET', '/api/shop/prices?country=UA&locale=uk');
    expect(ua.status).toBe(200);
    expect((ua.json as { prices: Record<string, unknown> }).prices['t1']).toEqual({
      amountMinor: 4900,
      currency: 'UAH',
      taxIncluded: true,
    });
    expect((await call({ web: fake, shopEnabled: false }, 'GET', '/api/shop/prices')).status).toBe(
      404,
    );
    expect((await call({ web: null }, 'GET', '/api/shop/prices')).status).toBe(503);
    expect((await call({ web: fake }, 'GET', '/api/shop/prices?locale=xx-yy')).status).toBe(400);
  });
});

describe('account deletion (#109)', () => {
  it('the checkouts go with the account', async () => {
    const fake = new FakeBillingProvider();
    const p = await person();
    const { checkoutId } = await startPurchase(fake, p);
    await h.db.transaction((tx) => deleteUsersIn(tx, [p.id]));
    expect(await checkoutRow(checkoutId)).toBeUndefined();
  });
});
