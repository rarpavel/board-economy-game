/**
 * Rows of the «Скіни» tabs (UX v2 §4.2 item states, §5): the catalogue items of the tab's class with the button state.
 * Ownership comes from the server (`GET /api/items`, entitlements of issue 119); the client never grants anything.
 */
import { COSMETICS, type CosmeticItem } from '@rollisle/skins';
import type { Appearance } from '../net/appearance.ts';
import type { Price } from '../net/shop.ts';

export const SKIN_TABS = ['skin', 'pawnSet', 'diceMaterial'] as const;
export type SkinTab = (typeof SKIN_TABS)[number];

export type SkinRowState =
  | { readonly kind: 'chosen' }
  | { readonly kind: 'choose' }
  /** A board skin this player has: chosen per room, not worn (D182). */
  | { readonly kind: 'unlocked' }
  | { readonly kind: 'level'; readonly level: number }
  | { readonly kind: 'achievement' }
  | { readonly kind: 'buy'; readonly price: Price }
  /** For sale with the shop on, but the price did not load: «Купити» inactive, «Немає зв'язку» (UX v2 §5). */
  | { readonly kind: 'noPrice' }
  | { readonly kind: 'want' }
  | { readonly kind: 'wanted' };

export interface SkinRow {
  readonly item: CosmeticItem;
  readonly state: SkinRowState;
  /** «Уже твоє» next to the state: bought, here or on another platform (D73). */
  readonly bought: boolean;
}

export interface ShopView {
  readonly owned: readonly string[];
  readonly wanted: readonly string[];
  /** What the player wears (`Профіль → Вигляд`): the pawn set and dice are chosen here. */
  readonly worn: Appearance;
  readonly shopEnabled: boolean;
  /** Prices by tier; null when they did not load. */
  readonly prices: ReadonlyMap<string, Price> | null;
}

function stateOf(item: CosmeticItem, view: ShopView): SkinRowState {
  const has = item.source.kind === 'base' || view.owned.includes(item.id);
  if (has) {
    if (item.class === 'skin') return { kind: 'unlocked' };
    const slot = item.class === 'pawnSet' ? 'pawnSet' : 'diceMaterial';
    const worn = view.worn[slot];
    // Nothing worn (never chosen, or a refunded item the server no longer reports) is the standard look.
    const chosen = worn === item.id || (worn === undefined && item.source.kind === 'base');
    return chosen ? { kind: 'chosen' } : { kind: 'choose' };
  }
  if (item.price !== undefined) {
    if (!view.shopEnabled)
      return view.wanted.includes(item.id) ? { kind: 'wanted' } : { kind: 'want' };
    const price = view.prices?.get(item.price.tier);
    return price === undefined ? { kind: 'noPrice' } : { kind: 'buy', price };
  }
  if (item.source.kind === 'level') return { kind: 'level', level: item.source.level };
  return { kind: 'achievement' };
}

const TAB_PREFIX = new Map<string, SkinTab>(SKIN_TABS.map((c) => [`${c}.`, c]));

/** A server's item of a «Скіни» class that the catalogue does not list, by its id; undefined for any other id. */
function shopOnlyItem(id: string): CosmeticItem | undefined {
  const dot = id.indexOf('.');
  const cls = TAB_PREFIX.get(id.slice(0, dot + 1));
  if (dot <= 0 || cls === undefined) return undefined;
  return { id, class: cls, nameKey: `cosmetic.${id}`, source: { kind: 'shop' } };
}

/**
 * A bought item as «Скіни» lists it (round-4 audit u4 M5: the checkout return page shows it): the catalogue's item, or
 * the server's item of a «Скіни» class the catalogue does not list; undefined for any other id.
 */
export function boughtItem(id: string): CosmeticItem | undefined {
  return COSMETICS.find((i) => i.id === id) ?? shopOnlyItem(id);
}

/**
 * The catalogue with the server's items for sale: a known item takes the server's tier, an unknown one of a «Скіни»
 * class (the e2e test skin, a skin whose art ships later) is listed by its id. The server's list is what is for sale.
 */
export function withOffer(
  catalogue: readonly CosmeticItem[],
  items: ReadonlyMap<string, string> | null,
): readonly CosmeticItem[] {
  if (items === null) return catalogue;
  const known = new Set(catalogue.map((i) => i.id));
  const extra: CosmeticItem[] = [];
  for (const [id, tier] of items) {
    if (known.has(id)) continue;
    const listed = shopOnlyItem(id);
    if (listed !== undefined) extra.push({ ...listed, price: { tier } });
  }
  return [
    ...catalogue.map((i) => {
      const tier = items.get(i.id);
      return tier === undefined || i.price?.tier === tier ? i : { ...i, price: { tier } };
    }),
    ...extra,
  ];
}

/** The catalogue without what the player could only buy: a store build sells nothing (З850). Bought items stay. */
export function withoutSales(
  catalogue: readonly CosmeticItem[],
  owned: readonly string[],
): readonly CosmeticItem[] {
  return catalogue.filter((i) => i.price === undefined || owned.includes(i.id));
}

/** Owned first, then for sale, then the locked ones by the level that opens them (catalogue order within each). */
export function skinRows(
  tab: SkinTab,
  view: ShopView,
  catalogue: readonly CosmeticItem[] = COSMETICS,
): SkinRow[] {
  const rank = (r: SkinRow): number => {
    const k = r.state.kind;
    if (k === 'chosen' || k === 'choose' || k === 'unlocked') return 0;
    if (k === 'buy' || k === 'noPrice' || k === 'want' || k === 'wanted') return 1;
    return r.state.kind === 'level' ? 2 + r.state.level : 100;
  };
  return catalogue
    .filter((i) => i.class === tab)
    .map((item) => ({
      item,
      state: stateOf(item, view),
      bought: item.price !== undefined && view.owned.includes(item.id),
    }))
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
    .map(({ r }) => r);
}
