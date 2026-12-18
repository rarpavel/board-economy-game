/**
 * #119 decision 2: the shop's view of the cosmetics catalogue (#112, `@rollisle/skins`). Base items are owned by
 * everyone without a row; an item is for sale only with a price tier (D26: set later), so none is in the MVP.
 */
import { COSMETICS, type CosmeticClass, type CosmeticItem } from '@rollisle/skins';

export interface ShopItem {
  readonly id: string;
  readonly class: CosmeticClass;
  /** Owned by everyone, no entitlement row. */
  readonly free: boolean;
  /** Price tier of the store; null = not for sale. */
  readonly price: null | { readonly tier: string };
}

export function shopItemOf(i: CosmeticItem): ShopItem {
  return { id: i.id, class: i.class, free: i.source.kind === 'base', price: i.price ?? null };
}

export const SHOP_ITEMS: readonly ShopItem[] = COSMETICS.map(shopItemOf);

export type Catalogue = ReadonlyMap<string, ShopItem>;

export function catalogueOf(items: readonly ShopItem[]): Catalogue {
  return new Map(items.map((i) => [i.id, i]));
}
