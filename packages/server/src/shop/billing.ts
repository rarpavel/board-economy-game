/**
 * ADR 0005: one adapter per store behind one interface. No provider is registered and no payment SDK is added until
 * the merchant of record is chosen (#129, D210). A provider confirms purchases server-to-server and grants through
 * `grant` with its store transaction id.
 */
import type { EntitlementPlatform } from './entitlements.ts';
import type { ShopItem } from './catalogue.ts';

export interface CheckoutStart {
  /** Where the client continues the payment (the store's page or sheet). */
  readonly url: string;
}

export interface BillingProvider {
  readonly platform: EntitlementPlatform;
  checkout(input: { readonly userId: string; readonly item: ShopItem }): Promise<CheckoutStart>;
}

/** Decision 3: `SHOP_ENABLED` (env), off unless exactly `true`. */
export function shopEnabledFromEnv(env: Readonly<Record<string, string | undefined>>): boolean {
  return env['SHOP_ENABLED'] === 'true';
}

/** Spec 129 decision 1: a price of a tier in integer minor units (cents, kopiykas), tax included. */
export interface Price {
  readonly amountMinor: number;
  readonly currency: string;
  readonly taxIncluded: true;
}

export const BILLING_EVENT_KINDS = [
  'paid',
  'failed',
  'cancelled',
  'refunded',
  'chargeback',
] as const;
export type BillingEventKind = (typeof BILLING_EVENT_KINDS)[number];

/**
 * A provider's webhook, already verified. `cancelled` = the buyer left the provider's page without paying (decision 3
 * keeps a `cancelled` status; real providers report it as an expired or cancelled session).
 */
export interface BillingEvent {
  readonly eventId: string;
  readonly kind: BillingEventKind;
  readonly sessionId: string;
  /** The store transaction; present for `paid`, `refunded` and `chargeback`. */
  readonly transactionId: string | null;
}

export interface CheckoutInput {
  readonly userId: string;
  readonly itemId: string;
  readonly priceTier: string;
  readonly country: string | null;
  readonly locale: string;
  readonly returnUrl: string;
}

/**
 * Spec 129 decision 1: the web merchant of record's adapter (hosted checkout, signed webhooks). Only the fake one
 * exists until Pasha picks the MoR (#129).
 */
export interface WebBillingProvider {
  /** Path segment of `/api/billing/{name}/webhook` and `checkouts.provider`. */
  readonly name: string;
  createCheckout(input: CheckoutInput): Promise<{ sessionId: string; redirectUrl: string }>;
  getPrices(country: string | null, locale: string): Promise<ReadonlyMap<string, Price>>;
  /** Checks the signature itself; null for a bad signature or a body it does not understand. */
  parseWebhook(
    rawBody: Buffer,
    headers: Readonly<Record<string, string | string[] | undefined>>,
  ): BillingEvent | null;
}

/**
 * Decision 2: `BILLING_FAKE=1` registers the fake provider, and refuses to boot in production (a fake «Pay» must never
 * grant on the real server).
 */
export function billingFakeFromEnv(env: Readonly<Record<string, string | undefined>>): boolean {
  if (env['BILLING_FAKE'] !== '1') return false;
  if (env['NODE_ENV'] === 'production')
    throw new Error('BILLING_FAKE=1 is not allowed with NODE_ENV=production');
  return true;
}

/** Decision 5 (D77, D208): the 27 EU states and the UK, where the 14-day waiver is asked before paying. */
export const WAIVER_COUNTRIES: ReadonlySet<string> = new Set([
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
  'GB',
]);

/** An unknown country is treated as EU/UK: the waiver errs on the buyer's side. */
export function waiverRequired(country: string | null): boolean {
  return country === null || WAIVER_COUNTRIES.has(country);
}
