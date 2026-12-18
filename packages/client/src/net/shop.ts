/**
 * Shop API client (issue 119, issue 237 / spec 129 decisions 4–6; server PR 321):
 * - `GET /api/config` → `{ shopEnabled }` (no session).
 * - `GET /api/items` → `{ owned, wanted }`; `POST /api/items/{id}/want` → «Хочу цей скін» (D71).
 * - `GET /api/shop/prices?country=&locale=` → `{ prices: { [tier]: { amountMinor, currency, taxIncluded } } }`.
 * - `POST /api/purchases` `{ itemId, platform: 'web', waiverAccepted, country, locale }` → `{ checkoutId, redirectUrl }`;
 *   403 `needs_account` | `not_allowed`, 409 `owned`, 422 `waiver_required`, 404 off, 503 no provider.
 * - `GET /api/purchases/{checkoutId}` → `{ status: open | paid | failed | cancelled | expired, itemId }`.
 * - `/geo` (Cloudflare Pages Function on the client's own origin) → `{ country }` for the 14-day waiver (decision 5).
 * Every answer is checked; anything else reads as «no connection».
 */
import type { Locale } from '../i18n/i18n.ts';

/** Integer minor units (AGENTS.md: no floats for money), with tax (decision 1). */
export interface Price {
  readonly amountMinor: number;
  readonly currency: string;
}

export interface ShopItems {
  readonly owned: readonly string[];
  readonly wanted: readonly string[];
}

export type CheckoutStatus = 'open' | 'paid' | 'failed' | 'cancelled' | 'expired';

export type PurchaseStart =
  | { readonly ok: true; readonly checkoutId: string; readonly redirectUrl: string }
  | {
      readonly refused:
        'needsAccount' | 'notAllowed' | 'owned' | 'waiverRequired' | 'unavailable' | 'failed';
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STATUSES = new Set<string>(['open', 'paid', 'failed', 'cancelled', 'expired']);
const ids = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

export function parsePrices(body: unknown): ReadonlyMap<string, Price> | null {
  const prices = (body as { prices?: unknown } | null)?.prices;
  if (typeof prices !== 'object' || prices === null) return null;
  const out = new Map<string, Price>();
  for (const [tier, p] of Object.entries(prices as Record<string, unknown>)) {
    const r = (p ?? {}) as Record<string, unknown>;
    const amount = r['amountMinor'];
    const currency = r['currency'];
    if (
      Number.isSafeInteger(amount) &&
      (amount as number) >= 0 &&
      typeof currency === 'string' &&
      /^[A-Z]{3}$/.test(currency)
    )
      out.set(tier, { amountMinor: amount as number, currency });
  }
  return out;
}

/** «Купити Острів, 99 гривень»: the price in full, also for the screen reader (UX v2 §5 rules). */
export function formatPrice(locale: Locale, p: Price): string {
  const fmt = new Intl.NumberFormat(locale === 'uk' ? 'uk-UA' : 'en-GB', {
    style: 'currency',
    currency: p.currency,
  });
  const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
  // Integer minor units to the currency's major unit, exactly (no float arithmetic on the amount itself).
  const major = digits === 0 ? p.amountMinor : p.amountMinor / 10 ** digits;
  return fmt.format(major);
}

/** The two-letter country from `/geo`; null when unknown (Cloudflare `XX`/`T1`, no function in development). */
export async function geoCountry(fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchFn('/geo', { cache: 'no-store' });
    if (!res.ok) return null;
    const c = ((await res.json().catch(() => null)) as { country?: unknown } | null)?.country;
    return typeof c === 'string' && /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : null;
  } catch {
    return null;
  }
}

export async function shopEnabled(
  endpoint: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchFn(`${endpoint}/api/config`);
    if (!res.ok) return false;
    return (
      ((await res.json().catch(() => null)) as { shopEnabled?: unknown } | null)?.shopEnabled ===
      true
    );
  } catch {
    return false;
  }
}

export class ShopApi {
  private readonly endpoint: string;
  private readonly token: string;
  private readonly fetchFn: typeof fetch;

  constructor(endpoint: string, token: string, fetchFn: typeof fetch = fetch) {
    this.endpoint = endpoint;
    this.token = token;
    this.fetchFn = fetchFn;
  }

  private async call(path: string, method = 'GET', body?: unknown): Promise<Response | null> {
    try {
      // A local, so the browser's fetch is not called with this object as `this` (Illegal invocation).
      const fetchFn = this.fetchFn;
      return await fetchFn(`${this.endpoint}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      return null;
    }
  }

  async items(): Promise<ShopItems | null> {
    const res = await this.call('/api/items');
    if (res === null || !res.ok) return null;
    const b = (await res.json().catch(() => null)) as { owned?: unknown; wanted?: unknown } | null;
    return b === null || !Array.isArray(b.owned)
      ? null
      : { owned: ids(b.owned), wanted: ids(b.wanted) };
  }

  /** True once recorded (also when it already was); false = no connection. */
  async want(itemId: string): Promise<boolean> {
    const res = await this.call(`/api/items/${encodeURIComponent(itemId)}/want`, 'POST');
    return res !== null && res.ok;
  }

  async prices(country: string | null, locale: Locale): Promise<ReadonlyMap<string, Price> | null> {
    const q = new URLSearchParams({ locale });
    if (country !== null) q.set('country', country);
    const res = await this.call(`/api/shop/prices?${q.toString()}`);
    if (res === null || !res.ok) return null;
    return parsePrices(await res.json().catch(() => null));
  }

  async purchase(
    itemId: string,
    waiverAccepted: boolean,
    country: string | null,
    locale: Locale,
  ): Promise<PurchaseStart> {
    const res = await this.call('/api/purchases', 'POST', {
      itemId,
      platform: 'web',
      waiverAccepted,
      ...(country === null ? {} : { country }),
      locale,
    });
    if (res === null) return { refused: 'failed' };
    const b = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok) {
      const checkoutId = b?.['checkoutId'];
      const redirectUrl = b?.['redirectUrl'];
      return typeof checkoutId === 'string' &&
        UUID.test(checkoutId) &&
        typeof redirectUrl === 'string'
        ? { ok: true, checkoutId, redirectUrl }
        : { refused: 'failed' };
    }
    const error = b?.['error'];
    if (res.status === 403 && error === 'needs_account') return { refused: 'needsAccount' };
    if (res.status === 403 && error === 'not_allowed') return { refused: 'notAllowed' };
    if (res.status === 409) return { refused: 'owned' };
    if (res.status === 422) return { refused: 'waiverRequired' };
    if (res.status === 404 || res.status === 503) return { refused: 'unavailable' };
    return { refused: 'failed' };
  }

  /** Null = no connection or not this buyer's checkout. */
  async checkout(checkoutId: string): Promise<{ status: CheckoutStatus; itemId: string } | null> {
    if (!UUID.test(checkoutId)) return null;
    const res = await this.call(`/api/purchases/${checkoutId}`);
    if (res === null || !res.ok) return null;
    const b = (await res.json().catch(() => null)) as { status?: unknown; itemId?: unknown } | null;
    return typeof b?.status === 'string' && STATUSES.has(b.status) && typeof b.itemId === 'string'
      ? { status: b.status as CheckoutStatus, itemId: b.itemId }
      : null;
  }
}

/** The provider's page: the fake provider gives a path on the game server (spec 129 note), a real one a full URL. */
export function checkoutUrl(endpoint: string, redirectUrl: string): string | null {
  try {
    const url = new URL(redirectUrl, endpoint);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}
