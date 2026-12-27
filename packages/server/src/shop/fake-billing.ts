/**
 * Spec 129 decision 2 (прийнято за дорученням Pasha): the fake web provider for development and e2e. Its checkout page
 * `/dev/fake-checkout/{sessionId}` has «Pay», «Fail», «Cancel» and «Refund» buttons; each posts a webhook signed with
 * this process's random test secret through the same verification as a real provider. «Return» goes back to the shop
 * with no webhook, as a buyer whose confirmation is late (the slow path, decision 6); a later «Pay» still lands. Registered only with
 * `BILLING_FAKE=1` outside production (`billingFakeFromEnv`).
 */
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  BILLING_EVENT_KINDS,
  type BillingEvent,
  type CheckoutInput,
  type Price,
  type WebBillingProvider,
} from './billing.ts';

export const FAKE_PROVIDER = 'fake';
export const FAKE_SIGNATURE_HEADER = 'x-fake-signature';
export const FAKE_ACTIONS = ['pay', 'fail', 'cancel', 'refund'] as const;
export type FakeAction = (typeof FAKE_ACTIONS)[number];
/** The page's «Return» button: redirect back without a webhook. */
export const FAKE_RETURN = 'return';

const ACTION_KIND = {
  pay: 'paid',
  fail: 'failed',
  cancel: 'cancelled',
  refund: 'refunded',
} as const satisfies Record<FakeAction, BillingEvent['kind']>;

/** Sessions the page can still act on; a dev process keeps at most this many. */
const MAX_SESSIONS = 1000;

const SessionId = z.string().regex(/^fs_[0-9a-f-]{36}$/);
const EventBody = z.strictObject({
  eventId: z.string().min(1).max(100),
  kind: z.enum(BILLING_EVENT_KINDS),
  sessionId: SessionId,
  transactionId: z.string().min(1).max(100).nullable(),
});

export class FakeBillingProvider implements WebBillingProvider {
  readonly name = FAKE_PROVIDER;
  private readonly secret: Buffer;
  private readonly sessions = new Map<string, { readonly returnUrl: string }>();

  constructor(secret: Buffer = randomBytes(32)) {
    this.secret = secret;
  }

  createCheckout(input: CheckoutInput): Promise<{ sessionId: string; redirectUrl: string }> {
    const sessionId = `fs_${randomUUID()}`;
    if (this.sessions.size >= MAX_SESSIONS) {
      const oldest = this.sessions.keys().next();
      if (oldest.done !== true) this.sessions.delete(oldest.value);
    }
    this.sessions.set(sessionId, { returnUrl: input.returnUrl });
    return Promise.resolve({ sessionId, redirectUrl: `/dev/fake-checkout/${sessionId}` });
  }

  /** Tier `tN`: N × 1 € − 1 cent, or N × 49 ₴ in Ukraine (test numbers only). */
  getPrices(country: string | null): Promise<ReadonlyMap<string, Price>> {
    const prices = new Map<string, Price>();
    for (let n = 1; n <= 10; n += 1) {
      prices.set(
        `t${n}`,
        country === 'UA'
          ? { amountMinor: n * 4900, currency: 'UAH', taxIncluded: true }
          : { amountMinor: n * 100 - 1, currency: 'EUR', taxIncluded: true },
      );
    }
    return Promise.resolve(prices);
  }

  parseWebhook(
    rawBody: Buffer,
    headers: Readonly<Record<string, string | string[] | undefined>>,
  ): BillingEvent | null {
    const signature = headers[FAKE_SIGNATURE_HEADER];
    if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) return null;
    if (!timingSafeEqual(Buffer.from(signature, 'hex'), this.mac(rawBody))) return null;
    try {
      const parsed = EventBody.safeParse(JSON.parse(rawBody.toString('utf8')));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  /** Where the page sends the buyer back; null for a session this process did not start. */
  returnUrlOf(sessionId: string): string | null {
    return this.sessions.get(sessionId)?.returnUrl ?? null;
  }

  /** The signed webhook a button of the page posts; null for an unknown session. */
  webhookFor(
    sessionId: string,
    action: FakeAction,
  ): { rawBody: Buffer; headers: Record<string, string> } | null {
    if (!this.sessions.has(sessionId)) return null;
    const kind = ACTION_KIND[action];
    const event: BillingEvent = {
      eventId: `fe_${randomUUID()}`,
      kind,
      sessionId,
      transactionId: kind === 'paid' || kind === 'refunded' ? `ft_${sessionId.slice(3)}` : null,
    };
    const rawBody = Buffer.from(JSON.stringify(event));
    return { rawBody, headers: { [FAKE_SIGNATURE_HEADER]: this.mac(rawBody).toString('hex') } };
  }

  private mac(body: Buffer): Buffer {
    return createHmac('sha256', this.secret).update(body).digest();
  }
}

/** The dev checkout page; plain HTML forms, no script. Actions are relative, so the page also works behind the release proxy's `/game` prefix. */
export function fakeCheckoutPage(sessionId: string): string {
  const button = (action: FakeAction, label: string): string =>
    `<form method="post" action="${sessionId}/${action}"><button type="submit" data-testid="fake-${action}">${label}</button></form>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Fake checkout</title></head><body><h1>Fake checkout (test only)</h1><p>${sessionId}</p>${button('pay', 'Pay')}${button('fail', 'Fail')}${button('cancel', 'Cancel')}${button('refund', 'Refund')}<form method="post" action="${sessionId}/${FAKE_RETURN}"><button type="submit" data-testid="fake-${FAKE_RETURN}">Return</button></form></body></html>`;
}

export const isFakeSessionId = (s: string): boolean => SessionId.safeParse(s).success;
