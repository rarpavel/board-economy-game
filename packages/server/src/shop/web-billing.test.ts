/** #237 (spec 129) without a database: the fake provider's boot guard, signature, prices, the waiver countries. */
import { describe, expect, it } from 'vitest';
import {
  billingFakeFromEnv,
  WAIVER_COUNTRIES,
  waiverRequired,
  type WebBillingProvider,
} from './billing.ts';
import { FAKE_SIGNATURE_HEADER, FakeBillingProvider, fakeCheckoutPage } from './fake-billing.ts';

const checkoutInput = {
  userId: 'u1',
  itemId: 'skin.x',
  priceTier: 't1',
  country: 'DE',
  locale: 'uk',
  returnUrl: 'https://app.invalid/shop/checkout/1',
};

describe('fake provider (decision 2)', () => {
  it('BILLING_FAKE=1 registers it and refuses to boot in production', () => {
    expect(billingFakeFromEnv({})).toBe(false);
    expect(billingFakeFromEnv({ BILLING_FAKE: 'true' })).toBe(false);
    expect(billingFakeFromEnv({ BILLING_FAKE: '1', NODE_ENV: 'development' })).toBe(true);
    expect(() => billingFakeFromEnv({ BILLING_FAKE: '1', NODE_ENV: 'production' })).toThrow(
      /production/,
    );
    expect(billingFakeFromEnv({ NODE_ENV: 'production' })).toBe(false);
  });

  it('its own signed webhooks parse; a bad or missing signature, another secret or a changed body do not', async () => {
    const fake = new FakeBillingProvider();
    const { sessionId, redirectUrl } = await fake.createCheckout(checkoutInput);
    expect(redirectUrl).toBe(`/dev/fake-checkout/${sessionId}`);
    expect(fake.returnUrlOf(sessionId)).toBe(checkoutInput.returnUrl);
    const hook = fake.webhookFor(sessionId, 'pay');
    if (hook === null) throw new Error('no hook');
    expect(fake.parseWebhook(hook.rawBody, hook.headers)).toMatchObject({
      kind: 'paid',
      sessionId,
      transactionId: `ft_${sessionId.slice(3)}`,
    });
    expect(fake.parseWebhook(hook.rawBody, {})).toBeNull();
    expect(fake.parseWebhook(hook.rawBody, { [FAKE_SIGNATURE_HEADER]: 'ab' })).toBeNull();
    expect(new FakeBillingProvider().parseWebhook(hook.rawBody, hook.headers)).toBeNull();
    const changed = Buffer.from(hook.rawBody.toString('utf8').replace('paid', 'refunded'));
    expect(fake.parseWebhook(changed, hook.headers)).toBeNull();
    expect(fake.webhookFor('fs_00000000-0000-0000-0000-000000000000', 'pay')).toBeNull();
  });

  it('fail and cancel carry no transaction; refund carries the paid one', async () => {
    const fake = new FakeBillingProvider();
    const { sessionId } = await fake.createCheckout(checkoutInput);
    const parse = (a: 'fail' | 'cancel' | 'refund') => {
      const hook = fake.webhookFor(sessionId, a);
      return hook === null ? null : fake.parseWebhook(hook.rawBody, hook.headers);
    };
    expect(parse('fail')).toMatchObject({ kind: 'failed', transactionId: null });
    expect(parse('cancel')).toMatchObject({ kind: 'cancelled', transactionId: null });
    expect(parse('refund')).toMatchObject({
      kind: 'refunded',
      transactionId: `ft_${sessionId.slice(3)}`,
    });
  });

  it('prices are integer minor units, tax included', async () => {
    const provider: WebBillingProvider = new FakeBillingProvider();
    const prices = await provider.getPrices('UA', 'uk');
    expect(prices.get('t1')).toEqual({ amountMinor: 4900, currency: 'UAH', taxIncluded: true });
    const eu = await provider.getPrices(null, 'en');
    expect(eu.get('t2')).toEqual({ amountMinor: 199, currency: 'EUR', taxIncluded: true });
    for (const p of eu.values()) expect(Number.isInteger(p.amountMinor)).toBe(true);
  });

  it('the page has the four buttons and nothing else from the request', () => {
    const page = fakeCheckoutPage('fs_00000000-0000-0000-0000-000000000000');
    for (const a of ['pay', 'fail', 'cancel', 'refund'])
      expect(page).toContain(`data-testid="fake-${a}"`);
    expect(page).not.toContain('<script');
  });
});

describe('waiver countries (decision 5)', () => {
  it('the 27 EU states and GB; unknown counts as EU/UK', () => {
    expect(WAIVER_COUNTRIES.size).toBe(28);
    expect(waiverRequired('DE')).toBe(true);
    expect(waiverRequired('GB')).toBe(true);
    expect(waiverRequired(null)).toBe(true);
    expect(waiverRequired('UA')).toBe(false);
    expect(waiverRequired('US')).toBe(false);
    expect(waiverRequired('CH')).toBe(false);
  });
});
