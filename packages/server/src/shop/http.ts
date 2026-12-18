/**
 * #119 HTTP routes (bearer session like the other profile routes):
 * - `GET  /api/config` → `{ shopEnabled }` (no session needed)
 * - `GET  /api/items` → `{ owned, wanted }` (button states «Ти вже хочеш» and the showcase badge, on every device)
 * - `POST /api/items/{id}/want` → «Хочу цей скін» (D71)
 * - `POST /api/items/{id}/trial` → `{ token, left }`, «Спробувати з ботами» (D76, D208)
 * - `POST /api/showcase/offer` → `{ show }`, the results offer at most once a week, never for 13–17 (D76, D191)
 * - `POST /api/purchases` `{ itemId, platform }` → flag off 404; guest 403 `needs_account`; no provider 503
 * - `GET /api/profile/achievements` → all 30 with progress and unlock date (#113 decision 7)
 * - `GET|PUT /api/profile/appearance` `{ slot, itemId | null }` → «Профіль → Вигляд» (#112, D182)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { GameAuth } from '../auth/auth.ts';
import type { Db } from '../db/client.ts';
import { isDeleting } from '../accounts/deleting.ts';
import { goalsOf, replaceGoal } from '../meta/goals-store.ts';
import { leagueOf, summaryOf, summarySeen } from '../meta/league-store.ts';
import { isMinor } from '../accounts/minor.ts';
import { readBody, send } from '../profile.ts';
import { APPEARANCE_SLOTS } from '@rollisle/skins';
import { achievementsOf } from '../meta/achievements-store.ts';
import { appearanceOf, equip } from './appearance.ts';
import type { BillingProvider } from './billing.ts';
import { healLevelRewards } from './rewards.ts';
import type { Catalogue } from './catalogue.ts';
import {
  issueTrial,
  ownedItems,
  owns,
  takeShowcaseOffer,
  want,
  wantedItems,
} from './entitlements.ts';

export const CONFIG_PATH = '/api/config';
export const ITEMS_PATH = /^\/api\/items(?:\/[^/]+\/(?:want|trial))?$/;
export const SHOWCASE_OFFER_PATH = '/api/showcase/offer';
export const PURCHASES_PATH = '/api/purchases';
export const APPEARANCE_PATH = '/api/profile/appearance';
export const ACHIEVEMENTS_PATH = '/api/profile/achievements';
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
});

export interface ShopDeps {
  readonly auth: GameAuth;
  readonly db: Db | null;
  readonly catalogue: Catalogue;
  readonly shopEnabled: boolean;
  /** ADR 0005: one adapter per store; none until the merchant of record is chosen (#129). */
  readonly providers: readonly BillingProvider[];
  readonly now?: () => Date;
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
      return send(res, 200, { shopEnabled: deps.shopEnabled });
    // With the flag off the purchase route does not exist (decision 3).
    if (path === '/api/purchases' && !deps.shopEnabled) return send(res, 404);

    const now = (deps.now ?? (() => new Date()))();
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
      const provider = deps.providers.find((p) => p.platform === body.platform);
      if (provider === undefined || db === null) return send(res, 503, { error: 'no_provider' });
      if (await owns(db, catalogue, me, item.id)) return send(res, 409, { error: 'owned' });
      return send(res, 200, await provider.checkout({ userId: me, item }));
    }
    if (db === null) return send(res, 503);
    if ((path === '/api/items' || path === APPEARANCE_PATH) && method !== 'POST')
      await healLevelRewards(db, me);
    if (path === '/api/items' && method === 'GET') {
      return send(res, 200, { owned: await ownedItems(db, me), wanted: await wantedItems(db, me) });
    }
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
    if (path === ACHIEVEMENTS_PATH && method === 'GET') {
      return send(res, 200, { achievements: await achievementsOf(db, me) });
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
      return send(res, 200, { appearance: await appearanceOf(db, catalogue, me) });
    }
    if (path === '/api/showcase/offer' && method === 'POST') {
      // D191: no purchase offer for 13–17 (#121 replaces the check with its policy helper).
      if (isMinor(user, now)) return send(res, 200, { show: false });
      return send(res, 200, { show: await takeShowcaseOffer(db, me, now) });
    }
    return send(res, 404);
  } catch (e) {
    console.error('shop request failed', (e as Error).message);
    if (!res.headersSent) send(res, 500);
    else res.end();
  }
}
