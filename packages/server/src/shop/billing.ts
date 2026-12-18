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
