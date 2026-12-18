/**
 * #119 decision 2: the shop side of the catalogue. Skins are items of class `skin`; the MVP skins are free (base,
 * everyone owns them without a row). #112 moves this list into `packages/skins/cosmetics/catalog.json`; paid
 * items exist only in test fixtures until prices are set (D26).
 */
export interface ShopItem {
  readonly id: string;
  readonly class: 'skin';
  /** Owned by everyone, no entitlement row. */
  readonly free: boolean;
  /** Price tier of the store (D26: set later); null = not for sale. */
  readonly price: null | { readonly tier: string };
}

export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: 'skin.ua', class: 'skin', free: true, price: null },
  { id: 'skin.island', class: 'skin', free: true, price: null },
];

export type Catalogue = ReadonlyMap<string, ShopItem>;

export function catalogueOf(items: readonly ShopItem[]): Catalogue {
  return new Map(items.map((i) => [i.id, i]));
}
