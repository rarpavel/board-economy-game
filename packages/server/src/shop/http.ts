/**
 * #119 HTTP routes (bearer session like the other profile routes):
 * - `GET  /api/config` → `{ shopEnabled, logins }` (no session needed; `logins` = sign-in methods the client may offer)
 * - `GET  /api/items` → `{ owned, wanted, refunded }` (refunded: purchases refunded in 30 days, g6 H2-H1) (button states «Ти вже хочеш» and the showcase badge, on every device)
 * - `POST /api/items/{id}/want` → «Хочу цей скін» (D71)
 * - `POST /api/items/{id}/trial` → `{ token, left }`, «Спробувати з ботами» (D76, D208)
 * - `POST /api/showcase/offer` → `{ show }`, the results offer at most once a week, never for 13–17 (D76, D191)
 * - `POST /api/purchases` `{ itemId, platform }` → flag off 404; guest 403 `needs_account`; no provider 503
 *   #237 (spec 129 decision 4), web: `+ { waiverAccepted?, country?, locale? }` → owned 409, 13–17 403 `not_allowed`,
 *   EU/UK or unknown country without the waiver 422 `waiver_required`, else `{ checkoutId, redirectUrl }`
 * - `GET /api/purchases/{checkoutId}` → `{ status, itemId }` of the buyer's own checkout (the waiting screen)
 * - `GET /api/shop/prices?country=&locale=` → `{ prices: { [tier]: { amountMinor, currency, taxIncluded } },
 *   items: { [itemId]: tier }, waiverRequired }` (waiver by the `/geo` country; unknown = true)
 * - `POST /api/billing/{provider}/webhook` → the provider's signed events (no session; bad signature 400)
 * - `GET /dev/fake-checkout/{sessionId}`, `POST …/{pay|fail|cancel|refund|return}` → the fake provider's page (BILLING_FAKE)
 * - `GET /api/profile/achievements` → all 30 and the fields (З910; `more`: the ones since З960) with progress and unlock date (#113 decision 7)
 * - `GET /api/profile/progress` → level, stars and XP into the level (UI redesign S9; `next` null at level 30)
 * - `GET /api/profile/last-result` → `{ result }`, the latest finished match of 30 days (retention audit H3, r2 M4)
 * - `GET /api/profile/matches` → `{ matches }`, the last 5 finished matches for «Профіль» (retention audit r2 M5)
 * - `GET /api/profile/matches/{matchId}/story` → `{ story }`, how the player's own match went (З640); null until the
 *   meta job counted it, and for a match the player did not sit in
 * - `GET /api/profile/matches/{matchId}` → `{ match }`, one finished match of the player (З750); 404 for anyone else's
 * - `GET /api/profile/stats` → `{ matches, wins, role, rents, topRent? }`, the player's own numbers for «Профіль» (З650)
 * - `GET|PUT /api/profile/appearance` `{ slot, itemId | null }` → «Профіль → Вигляд» (#112, D182)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { GameAuth } from '../auth/auth.ts';
import type { Login } from '../auth/logins.ts';
import type { Db } from '../db/client.ts';
import { isDeleting } from '../accounts/deleting.ts';
import { goalsOf, replaceGoal } from '../meta/goals-store.ts';
import { leagueOf, summaryOf, summarySeen } from '../meta/league-store.ts';
import { minorPolicy } from '../accounts/minor.ts';
import { readBody, readRawBody, send } from '../profile.ts';
import { APPEARANCE_SLOTS } from '@rollisle/skins';
import { achievementsAnswer } from '../meta/achievements-store.ts';
import { syncFieldAchievements } from '../meta/field-achievements.ts';
import { historyOf } from '../meta/history.ts';
import { storyOf } from '../meta/story.ts';
import { pastMatchOf } from '../meta/past-match.ts';
import { statsOf } from '../meta/stats.ts';
import { cancelledByUpdateOf, lastResultOf } from '../meta/last-result.ts';
import { appearanceOf, equip, equipEvent } from './appearance.ts';
import type { Analytics } from '../analytics/analytics.ts';
import {
  waiverRequired,
  type BillingProvider,
  type Price,
  type WebBillingProvider,
} from './billing.ts';
import {
  FAKE_ACTIONS,
  FAKE_RETURN,
  FakeBillingProvider,
  fakeCheckoutPage,
  isFakeSessionId,
} from './fake-billing.ts';
import { applyBillingEvent, checkoutOf, startCheckout } from './purchases.ts';
import { CHECKOUTS, type CheckoutRegistry } from './checkout-registry.ts';
import { healedItemRows, healLevelRewards, progressView } from './rewards.ts';
import type { Catalogue } from './catalogue.ts';
import {
  issueTrial,
  activeOf,
  owns,
  refundedOf,
  takeShowcaseOffer,
  want,
  wantedItems,
} from './entitlements.ts';

export const CONFIG_PATH = '/api/config';
export const ITEMS_PATH = /^\/api\/items(?:\/[^/]+\/(?:want|trial))?$/;
export const SHOWCASE_OFFER_PATH = '/api/showcase/offer';
export const PURCHASES_PATH = '/api/purchases';
export const PURCHASE_PATH = /^\/api\/purchases\/[^/]+$/;
export const PRICES_PATH = '/api/shop/prices';
export const WEBHOOK_PATH = /^\/api\/billing\/[^/]+\/webhook$/;
export const FAKE_CHECKOUT_PATH = /^\/dev\/fake-checkout\/[^/]+(?:\/[a-z]+)?$/;
export const APPEARANCE_PATH = '/api/profile/appearance';
export const ACHIEVEMENTS_PATH = '/api/profile/achievements';
/** UI redesign S9: level and XP of «Профіль» (`{ level, stars, xpTotal, xp, next }`). */
export const PROGRESS_PATH = '/api/profile/progress';
/** Retention audit H3: how the latest match ended, for the hub card «Поки тебе не було». */
export const LAST_RESULT_PATH = '/api/profile/last-result';
export const HISTORY_PATH = '/api/profile/matches';
export const STORY_PATH = /^\/api\/profile\/matches\/([^/]+)\/story$/;
export const PAST_MATCH_PATH = /^\/api\/profile\/matches\/([^/]+)$/;
export const STATS_PATH = '/api/profile/stats';
export const GOALS_PATH = '/api/goals';
export const GOALS_REPLACE_PATH = '/api/goals/replace';
export const LEAGUE_PATH = '/api/league';
export const LEAGUE_SUMMARY_PATH = '/api/league/summary';
export const LEAGUE_SEEN_PATH = '/api/league/summary/seen';

const ItemId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/);
const AppearanceBody = z.strictObject({
  slot: z.enum(APPEARANCE_SLOTS),
  itemId: ItemId.nullable(),
});
const ReplaceBody = z.strictObject({ slot: z.int().min(0).max(2) });
const SeenBody = z.strictObject({ week: z.string().regex(/^\d{4}-W\d{2}$/) });
const PurchaseBody = z.strictObject({
  itemId: ItemId,
  platform: z.enum(['web', 'ios', 'android', 'steam']),
  /** #237: the 14-day waiver checkbox of the confirmation card (D77, D208). */
  waiverAccepted: z.boolean().optional(),
  /** #237: the buyer's country from the web app's `/geo` (Cloudflare); null or absent = unknown. */
  country: z
    .string()
    .regex(/^[A-Z][A-Z0-9]$/)
    .nullable()
    .optional(),
  locale: z
    .string()
    .regex(/^[a-z]{2}(-[A-Z]{2})?$/)
    .optional(),
});
const Country = z.string().regex(/^[A-Z][A-Z0-9]$/);
/** The app's languages: prices are cached per country and language, so the key space stays small. */
const PriceLocale = z.enum(['uk', 'en']);
const Uuid = z.uuid();
/** Webhook bodies are small JSON; anything bigger is not a provider's event. */
const MAX_WEBHOOK_BYTES = 64 * 1024;
/** Decision 4: prices are cached an hour per country and locale. */
export const PRICES_TTL_MS = 60 * 60_000;
const MAX_PRICE_ENTRIES = 500;

/** Cloudflare's «unknown» and «Tor» codes are not countries: the waiver is asked (decision 5). */
const countryOf = (c: string | null | undefined): string | null =>
  c == null || c === 'XX' || c === 'T1' ? null : c;

export interface ShopDeps {
  readonly auth: GameAuth;
  readonly db: Db | null;
  readonly catalogue: Catalogue;
  readonly shopEnabled: boolean;
  /** ADR 0005: one adapter per store; none until the merchant of record is chosen (#129). */
  readonly providers: readonly BillingProvider[];
  /** #237: the web merchant of record (only the fake one until #129); null = web checkout answers 503. */
  readonly web?: WebBillingProvider | null;
  /** #237: the web app's origin for the provider's return link (WEB_ORIGIN); '' = same origin. */
  readonly webOrigin?: string;
  /** #100: `purchase` and `refund` of consenting buyers. */
  readonly analytics?: Analytics;
  /** Sign-in methods for `/api/config` (#109); absent = the field is left out. */
  readonly logins?: readonly Login[];
  /** #237 decision 7: open checkouts for the rooms' start hold (default: the process's registry). */
  readonly checkouts?: CheckoutRegistry;
  readonly now?: () => Date;
}

const priceCache = new WeakMap<WebBillingProvider, Map<string, { at: number; prices: object }>>();

async function pricesOf(
  provider: WebBillingProvider,
  country: string | null,
  locale: string,
  now: Date,
): Promise<object> {
  let cache = priceCache.get(provider);
  if (cache === undefined) {
    cache = new Map();
    priceCache.set(provider, cache);
  }
  const key = `${country ?? ''}|${locale}`;
  const hit = cache.get(key);
  if (hit !== undefined && now.getTime() - hit.at < PRICES_TTL_MS) return hit.prices;
  const map = await provider.getPrices(country, locale);
  const prices: Record<string, Price> = Object.fromEntries(map);
  if (cache.size >= MAX_PRICE_ENTRIES) cache.clear();
  cache.set(key, { at: now.getTime(), prices });
  return prices;
}

/** Verifies and applies one webhook; the answer for the provider (it retries anything but 2xx). */
async function receiveWebhook(
  deps: ShopDeps,
  provider: WebBillingProvider,
  rawBody: Buffer,
  headers: IncomingMessage['headers'],
  now: Date,
): Promise<number> {
  const event = provider.parseWebhook(rawBody, headers);
  if (event === null) return 400;
  if (deps.db === null) return 503;
  const outcome = await applyBillingEvent(deps.db, provider.name, event, now);
  // Decision 7: a paid, failed or cancelled checkout no longer holds a room's start.
  if (
    outcome.result === 'granted' ||
    outcome.result === 'duplicatePurchase' ||
    outcome.result === 'closed'
  )
    (deps.checkouts ?? CHECKOUTS).closed(outcome.checkoutId);
  if (
    deps.analytics !== undefined &&
    (outcome.result === 'granted' || outcome.result === 'revoked')
  ) {
    const tier = deps.catalogue.get(outcome.itemId)?.price?.tier;
    if (tier !== undefined)
      await deps.analytics.track(
        outcome.userId,
        outcome.result === 'granted' ? 'purchase' : 'refund',
        {
          sku: outcome.itemId,
          store: 'web',
          price_tier: tier,
        },
      );
  }
  return 200;
}

async function userOf(auth: GameAuth, req: IncomingMessage) {
  const headers = new Headers();
  if (req.headers.authorization !== undefined)
    headers.set('authorization', req.headers.authorization);
  const session = await auth.api.getSession({ headers });
  return session?.user ?? null;
}

async function json<T>(req: IncomingMessage, schema: z.ZodType<T>): Promise<T | null> {
  const raw = await readBody(req, 1024);
  if (raw === null) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Routes every #119 request; answers 404 for an unknown path. */
export async function handleShop(
  deps: ShopDeps,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const path = (req.url ?? '').split('?')[0] ?? '';
    const method = req.method ?? 'GET';
    if (path === '/api/config' && method === 'GET')
      return send(res, 200, {
        shopEnabled: deps.shopEnabled,
        ...(deps.logins === undefined ? {} : { logins: deps.logins }),
      });
    // With the flag off the purchase routes do not exist (decision 3).
    if (
      (path === PURCHASES_PATH || PURCHASE_PATH.test(path) || path === PRICES_PATH) &&
      !deps.shopEnabled
    )
      return send(res, 404);

    const now = (deps.now ?? (() => new Date()))();
    const web = deps.web ?? null;
    // #237: provider webhooks carry no session; the signature is the authentication. Refunds still arrive with the
    // flag off, so the route lives while a provider is registered.
    const hook = /^\/api\/billing\/([^/]+)\/webhook$/.exec(path);
    if (hook !== null) {
      if (web === null || hook[1] !== web.name) return send(res, 404);
      if (method !== 'POST') return send(res, 405);
      const raw = await readRawBody(req, MAX_WEBHOOK_BYTES);
      if (raw === null) return send(res, 413);
      return send(res, await receiveWebhook(deps, web, raw, req.headers, now));
    }
    const fake = /^\/dev\/fake-checkout\/([^/]+)(?:\/([a-z]+))?$/.exec(path);
    if (fake !== null) {
      if (!(web instanceof FakeBillingProvider)) return send(res, 404);
      const sessionId = fake[1] ?? '';
      const returnUrl = isFakeSessionId(sessionId) ? web.returnUrlOf(sessionId) : null;
      if (returnUrl === null) return send(res, 404);
      if (fake[2] === undefined && method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(fakeCheckoutPage(sessionId));
        return;
      }
      // «Return»: back to the shop before the confirmation lands (the slow path of decision 6); no webhook.
      if (fake[2] === FAKE_RETURN && method === 'POST') {
        res.writeHead(303, { location: returnUrl });
        res.end();
        return;
      }
      const action = FAKE_ACTIONS.find((a) => a === fake[2]);
      if (action === undefined || method !== 'POST') return send(res, 404);
      const hookCall = web.webhookFor(sessionId, action);
      if (hookCall === null) return send(res, 404);
      const status = await receiveWebhook(deps, web, hookCall.rawBody, hookCall.headers, now);
      if (status !== 200) return send(res, status);
      res.writeHead(303, { location: returnUrl });
      res.end();
      return;
    }
    if (path === PRICES_PATH && method === 'GET') {
      if (web === null) return send(res, 503, { error: 'no_provider' });
      const query = new URLSearchParams((req.url ?? '').split('?')[1] ?? '');
      const c = Country.safeParse(query.get('country'));
      const l = PriceLocale.safeParse(query.get('locale') ?? 'uk');
      if (!l.success) return send(res, 400, { error: 'invalid' });
      const country = countryOf(c.success ? c.data : null);
      // Items for sale and their tier, so the client prices items it has no art for (the e2e test skin).
      const items: Record<string, string> = {};
      for (const item of deps.catalogue.values())
        if (item.price !== null) items[item.id] = item.price.tier;
      return send(res, 200, {
        prices: await pricesOf(web, country, l.data, now),
        items,
        waiverRequired: waiverRequired(country),
      });
    }

    const user = await userOf(deps.auth, req);
    if (user === null) return send(res, 401);
    if (isDeleting(user)) return send(res, 403, { error: 'deleting' });
    const { db, catalogue } = deps;
    const me = user.id;

    if (path === '/api/purchases' && method === 'POST') {
      // D72: a purchase only with a linked account (a guest's purchase would be lost with the device).
      if (user.isAnonymous === true) return send(res, 403, { error: 'needs_account' });
      const body = await json(req, PurchaseBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      const item = catalogue.get(body.itemId);
      if (item?.price == null) return send(res, 404);
      if (body.platform === 'web' && web !== null && db !== null) {
        if (await owns(db, catalogue, me, item.id)) return send(res, 409, { error: 'owned' });
        // D191, spec 129 decision 8: no purchases for 13–17 until the lawyer answers (#123).
        if (!minorPolicy(user, now).purchaseAllowed)
          return send(res, 403, { error: 'not_allowed' });
        const country = countryOf(body.country);
        const waiverShown = waiverRequired(country);
        if (waiverShown && body.waiverAccepted !== true)
          return send(res, 422, { error: 'waiver_required' });
        const origin = deps.webOrigin ?? '';
        const started = await startCheckout(
          db,
          web,
          {
            userId: me,
            itemId: item.id,
            priceTier: item.price.tier,
            country,
            locale: body.locale ?? 'uk',
            waiverShown,
            waiverAccepted: body.waiverAccepted === true,
            returnUrl: (id) => `${origin}/shop/checkout/${id}`,
          },
          now,
        );
        (deps.checkouts ?? CHECKOUTS).opened(started.checkoutId, me, now.getTime());
        return send(res, 200, started);
      }
      const provider = deps.providers.find((p) => p.platform === body.platform);
      if (provider === undefined || db === null) return send(res, 503, { error: 'no_provider' });
      if (await owns(db, catalogue, me, item.id)) return send(res, 409, { error: 'owned' });
      return send(res, 200, await provider.checkout({ userId: me, item }));
    }
    if (PURCHASE_PATH.test(path) && method === 'GET') {
      const id = Uuid.safeParse(path.slice(PURCHASES_PATH.length + 1));
      if (!id.success || db === null) return send(res, 404);
      const checkout = await checkoutOf(db, me, id.data);
      return checkout === null ? send(res, 404) : send(res, 200, checkout);
    }
    if (db === null) return send(res, 503);
    if (path === '/api/items' && method === 'GET') {
      const [rows, wanted] = await Promise.all([healedItemRows(db, me), wantedItems(db, me)]);
      return send(res, 200, { owned: activeOf(rows), wanted, refunded: refundedOf(rows, now) });
    }
    if ((path === '/api/items' || path === APPEARANCE_PATH) && method !== 'POST')
      await healLevelRewards(db, me);
    const item = /^\/api\/items\/([^/]+)\/(want|trial)$/.exec(path);
    if (item !== null && method === 'POST') {
      const id = ItemId.safeParse(item[1]);
      if (!id.success) return send(res, 404);
      if (item[2] === 'want') {
        const result = await want(db, catalogue, me, id.data, now);
        if (result === 'unknown') return send(res, 404);
        return result === 'owned'
          ? send(res, 409, { error: 'owned' })
          : send(res, 200, { wanted: true });
      }
      const trial = await issueTrial(db, catalogue, me, id.data, now);
      if ('token' in trial) return send(res, 200, trial);
      if (trial.refused === 'unknown') return send(res, 404);
      return send(res, trial.refused === 'limit' ? 429 : 409, { error: trial.refused });
    }
    if (path === LEAGUE_PATH && method === 'GET') {
      const tab = new URL(req.url ?? '', 'http://x').searchParams.get('tab') ?? 'week';
      if (tab !== 'week' && tab !== 'all') return send(res, 400, { error: 'invalid' });
      return send(res, 200, await leagueOf(db, me, user.isAnonymous === true, tab, now));
    }
    if (path === LEAGUE_SUMMARY_PATH && method === 'GET') {
      return send(res, 200, { card: await summaryOf(db, me, now) });
    }
    if (path === LEAGUE_SEEN_PATH && method === 'POST') {
      const body = await json(req, SeenBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      await summarySeen(db, me, body.week, now);
      return send(res, 200, { seen: true });
    }
    if (path === GOALS_PATH && method === 'GET') {
      return send(res, 200, await goalsOf(db, me, now));
    }
    if (path === GOALS_REPLACE_PATH && method === 'POST') {
      const body = await json(req, ReplaceBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      const result = await replaceGoal(db, me, body.slot, now);
      if (result !== 'ok') return send(res, result === 'notGame' ? 400 : 409, { error: result });
      return send(res, 200, await goalsOf(db, me, now));
    }
    if (path === LAST_RESULT_PATH && method === 'GET') {
      const result = await lastResultOf(db, me, now);
      // Backlog C09 (З456): additive; older clients read only `result`.
      const after = result === null ? null : new Date(result.finishedAt);
      return send(res, 200, { result, cancelled: await cancelledByUpdateOf(db, me, now, after) });
    }
    if (path === HISTORY_PATH && method === 'GET') {
      return send(res, 200, { matches: await historyOf(db, me) });
    }
    const story = STORY_PATH.exec(path);
    if (story !== null && method === 'GET') {
      const id = Uuid.safeParse(story[1]);
      return id.success
        ? send(res, 200, { story: await storyOf(db, me, id.data) })
        : send(res, 404);
    }
    const past = PAST_MATCH_PATH.exec(path);
    if (past !== null && method === 'GET') {
      const id = Uuid.safeParse(past[1]);
      const match = id.success ? await pastMatchOf(db, me, id.data) : null;
      return match === null ? send(res, 404) : send(res, 200, { match });
    }
    if (path === STATS_PATH && method === 'GET') {
      return send(res, 200, await statsOf(db, me));
    }
    if (path === PROGRESS_PATH && method === 'GET') {
      return send(res, 200, await progressView(db, me));
    }
    if (path === ACHIEVEMENTS_PATH && method === 'GET') {
      // З910: matches played before the field achievements existed count too, from the first look at the profile.
      await syncFieldAchievements(db, me, now);
      return send(res, 200, await achievementsAnswer(db, me));
    }
    if (path === APPEARANCE_PATH && method === 'GET') {
      return send(res, 200, { appearance: await appearanceOf(db, catalogue, me) });
    }
    if (path === APPEARANCE_PATH && method === 'PUT') {
      const body = await json(req, AppearanceBody);
      if (body === null) return send(res, 400, { error: 'invalid' });
      const result = await equip(db, catalogue, me, body.slot, body.itemId, now);
      if (result === 'wrongSlot') return send(res, 400, { error: 'wrongSlot' });
      if (result === 'notOwned') return send(res, 403, { error: 'notOwned' });
      const event = equipEvent(body.slot, body.itemId);
      // Fire and forget: the event never touches the answer (track logs its own failures).
      if (event !== null) void deps.analytics?.track(me, 'cosmetic_equip', event, now);
      return send(res, 200, { appearance: await appearanceOf(db, catalogue, me) });
    }
    if (path === '/api/showcase/offer' && method === 'POST') {
      // D191, spec 121 decision 4: no purchase offer for 13–17.
      if (!minorPolicy(user, now).purchaseOfferInResults) return send(res, 200, { show: false });
      return send(res, 200, { show: await takeShowcaseOffer(db, me, now) });
    }
    return send(res, 404);
  } catch (e) {
    console.error('shop request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
