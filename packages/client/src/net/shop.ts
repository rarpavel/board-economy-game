/**
 * Shop API client (issue 119, issue 237 / spec 129 decisions 4–6; server PR 321):
 * - `GET /api/config` → `{ shopEnabled, logins }` (no session; logins = sign-in methods this server offers, issue 109).
 * - `GET /api/items` → `{ owned, wanted, refunded }`; `POST /api/items/{id}/want` → «Хочу цей скін» (D71).
 * - `POST /api/items/{id}/trial` → `{ token, left }` for one solo match with bots on that skin (D76, D208);
 *   429 at 3 a day, 409 owned, 404 unknown.
 * - `GET /api/shop/prices?country=&locale=` → `{ prices: { [tier]: { amountMinor, currency, taxIncluded } },
 *   items: { [itemId]: tier }, waiverRequired }` (the 14-day waiver by the country: EU27 + GB, or unknown).
 * - `POST /api/purchases` `{ itemId, platform: 'web', waiverAccepted, country, locale }` → `{ checkoutId, redirectUrl }`;
 *   403 `needs_account` | `not_allowed`, 409 `owned`, 422 `waiver_required`, 404 off, 503 no provider.
 * - `GET /api/purchases/{checkoutId}` → `{ status: open | paid | failed | cancelled | expired, itemId }`.
 * - `GET /api/me` → `{ policy }` (spec 121): `policy.purchaseAllowed` false for 13–17 (spec 129 decision 8).
 * - `/geo` (Cloudflare Pages Function on the client's own origin) → `{ country }` for the 14-day waiver (decision 5).
 * Every answer is checked; anything else reads as «no connection».
 */
import { SkinTrialToken } from '@rollisle/protocol';
import type { Locale } from '../i18n/i18n.ts';
import type { TokenStore } from './token-store.ts';

/** Integer minor units (AGENTS.md: no floats for money), with tax (decision 1). */
export interface Price {
  readonly amountMinor: number;
  readonly currency: string;
}

export interface ShopItems {
  readonly owned: readonly string[];
  readonly wanted: readonly string[];
  /** Purchases refunded in the last 30 days and not owned again (scenario audit g6 H2-H1); [] from an older server. */
  readonly refunded: readonly string[];
}

export type CheckoutStatus = 'open' | 'paid' | 'failed' | 'cancelled' | 'expired';

export type PurchaseStart =
  | { readonly ok: true; readonly checkoutId: string; readonly redirectUrl: string }
  | {
      readonly refused:
        'needsAccount' | 'notAllowed' | 'owned' | 'waiverRequired' | 'unavailable' | 'failed';
    };

/** A trial of a board skin: the room accepts the skin with the token once (protocol `SkinTrialToken`). */
export interface SkinTrial {
  readonly skin: string;
  readonly token: string;
}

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

/** Sign-in methods a server may offer (server `auth/logins.ts`), in the order the buttons show. */
export const LOGINS = ['email', 'google', 'apple', 'discord'] as const;
export type Login = (typeof LOGINS)[number];

export interface ShopConfig {
  readonly shopEnabled: boolean;
  /** Only the methods this server has configured; an older server without the field offers email only. */
  readonly logins: readonly Login[];
}

const OFF: ShopConfig = { shopEnabled: false, logins: ['email'] };

export function parseConfig(body: unknown): ShopConfig {
  const b = (body ?? {}) as { shopEnabled?: unknown; logins?: unknown };
  const listed = Array.isArray(b.logins) ? new Set(b.logins) : null;
  return {
    shopEnabled: b.shopEnabled === true,
    logins: listed === null ? ['email'] : LOGINS.filter((l) => listed.has(l)),
  };
}

export async function shopConfig(
  endpoint: string,
  fetchFn: typeof fetch = fetch,
): Promise<ShopConfig> {
  try {
    const res = await fetchFn(`${endpoint}/api/config`);
    if (!res.ok) return OFF;
    return parseConfig(await res.json().catch(() => null));
  } catch {
    return OFF;
  }
}

export async function shopEnabled(
  endpoint: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  return (await shopConfig(endpoint, fetchFn)).shopEnabled;
}

/** The prices answer: tier prices, the tier of every item for sale, and whether the waiver is asked. */
export interface ShopOffer {
  readonly prices: ReadonlyMap<string, Price>;
  /** Item id → tier, also for items this client has no art for (the e2e test skin). */
  readonly items: ReadonlyMap<string, string>;
  /** Absent on an older server: ask, which errs on the buyer's side. */
  readonly waiverRequired: boolean;
}

export function parseOffer(body: unknown): ShopOffer | null {
  const prices = parsePrices(body);
  if (prices === null) return null;
  const b = body as { items?: unknown; waiverRequired?: unknown };
  const items = new Map<string, string>();
  if (typeof b.items === 'object' && b.items !== null)
    for (const [id, tier] of Object.entries(b.items as Record<string, unknown>))
      if (typeof tier === 'string' && tier.length > 0) items.set(id, tier);
  return { prices, items, waiverRequired: b.waiverRequired !== false };
}

export class ShopApi {
  private readonly endpoint: string;
  /** A store is read on every call: linking a login may replace the token mid-purchase (the merge, D165). */
  private readonly token: string | Pick<TokenStore, 'get'>;
  private readonly fetchFn: typeof fetch;

  constructor(
    endpoint: string,
    token: string | Pick<TokenStore, 'get'>,
    fetchFn: typeof fetch = fetch,
  ) {
    this.endpoint = endpoint;
    this.token = token;
    this.fetchFn = fetchFn;
  }

  private async call(path: string, method = 'GET', body?: unknown): Promise<Response | null> {
    try {
      // A local, so the browser's fetch is not called with this object as `this` (Illegal invocation).
      const fetchFn = this.fetchFn;
      const token = typeof this.token === 'string' ? this.token : await this.token.get();
      if (token === null) return null;
      return await fetchFn(`${this.endpoint}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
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
    const b = (await res.json().catch(() => null)) as {
      owned?: unknown;
      wanted?: unknown;
      refunded?: unknown;
    } | null;
    return b === null || !Array.isArray(b.owned)
      ? null
      : { owned: ids(b.owned), wanted: ids(b.wanted), refunded: ids(b.refunded) };
  }

  /** True once recorded (also when it already was); false = no connection. */
  async want(itemId: string): Promise<boolean> {
    const res = await this.call(`/api/items/${encodeURIComponent(itemId)}/want`, 'POST');
    return res !== null && res.ok;
  }

  /** «Спробувати з ботами»: a single-use token the solo room takes for this skin; 'limit' after 3 today. */
  async trial(itemId: string): Promise<SkinTrial | 'limit' | 'owned' | null> {
    const res = await this.call(`/api/items/${encodeURIComponent(itemId)}/trial`, 'POST');
    if (res === null) return null;
    if (res.status === 429) return 'limit';
    if (res.status === 409) return 'owned';
    if (!res.ok) return null;
    const token = ((await res.json().catch(() => null)) as { token?: unknown } | null)?.token;
    return SkinTrialToken.safeParse(token).success && typeof token === 'string'
      ? { skin: itemId, token }
      : null;
  }

  /**
   * Spec 129 decision 8: whether this player may buy at all (false for 13–17), so «Купити» is hidden before a tap.
   * Anything but an explicit false reads as allowed: the server still refuses with 403 `not_allowed`.
   */
  async purchaseAllowed(): Promise<boolean> {
    const res = await this.call('/api/me');
    if (res === null || !res.ok) return true;
    const b = (await res.json().catch(() => null)) as {
      policy?: { purchaseAllowed?: unknown };
    } | null;
    return b?.policy?.purchaseAllowed !== false;
  }

  async prices(country: string | null, locale: Locale): Promise<ShopOffer | null> {
    const q = new URLSearchParams({ locale });
    if (country !== null) q.set('country', country);
    const res = await this.call(`/api/shop/prices?${q.toString()}`);
    if (res === null || !res.ok) return null;
    return parseOffer(await res.json().catch(() => null));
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

/**
 * The provider's page: the fake provider gives a path on the game server (spec 129 note), a real one a full URL.
 * A release build's endpoint is a path itself (`VITE_SERVER_URL=/game`, deploy/playtest/Caddyfile), so it is read
 * against the page and a server path goes under it (scenario audit r3 g6 H-1: `new URL(x, '/game')` threw, and «Оплатити»
 * said «Немає зв'язку»).
 */
export function checkoutUrl(
  endpoint: string,
  redirectUrl: string,
  page: string = location.href,
): string | null {
  try {
    const base = new URL(endpoint, page);
    const onServer = redirectUrl.startsWith('/') && !redirectUrl.startsWith('//');
    const url = onServer
      ? new URL(`${base.pathname.replace(/\/$/, '')}${redirectUrl}`, base)
      : new URL(redirectUrl);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}
