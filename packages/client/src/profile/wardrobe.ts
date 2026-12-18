/**
 * Rows of a «Вигляд» tab (issue 116 decision 4, UX v2 §4.2 item states): the standard look, then every catalogue item of
 * the slot's class with its state. Base items (no name of their own) are the standard look.
 */
import { COSMETICS, type AppearanceSlot, type CosmeticItem } from '@rollisle/skins';
import type { Locale } from '../i18n/i18n.ts';
import type { Wardrobe } from '../net/appearance.ts';

/** D182: the four tabs; pawn sets are chosen in «Скіни → Фішки». */
export const APPEARANCE_TABS = ['frame', 'title', 'pawnColor', 'diceMaterial'] as const;
export type AppearanceTab = (typeof APPEARANCE_TABS)[number] & AppearanceSlot;

export type RowState =
  | { readonly kind: 'chosen' }
  | { readonly kind: 'choose' }
  | { readonly kind: 'level'; readonly level: number }
  | { readonly kind: 'achievement' };

export interface WardrobeRow {
  /** Null = the standard look. */
  readonly id: string | null;
  /** Null = the standard look's own label. */
  readonly name: string | null;
  readonly state: RowState;
}

function stateOf(item: CosmeticItem, wardrobe: Wardrobe, worn: string | undefined): RowState {
  if (worn === item.id) return { kind: 'chosen' };
  if (item.source.kind === 'base' || wardrobe.owned.includes(item.id)) return { kind: 'choose' };
  if (item.source.kind === 'level') return { kind: 'level', level: item.source.level };
  return { kind: 'achievement' };
}

const rank = (i: CosmeticItem): number =>
  i.source.kind === 'level' ? i.source.level : i.source.kind === 'achievement' ? 100 : 200;

export function wardrobeRows(
  tab: AppearanceTab,
  wardrobe: Wardrobe,
  locale: Locale,
): WardrobeRow[] {
  const worn = wardrobe.appearance[tab];
  const items = COSMETICS.filter((i) => i.class === tab && i.name !== undefined);
  const owned = (i: CosmeticItem): boolean => wardrobe.owned.includes(i.id);
  // Owned first (in catalogue order), then the locked ones by the level that opens them.
  const sorted = [
    ...items.filter(owned),
    ...items.filter((i) => !owned(i)).sort((a, b) => rank(a) - rank(b)),
  ];
  return [
    { id: null, name: null, state: worn === undefined ? { kind: 'chosen' } : { kind: 'choose' } },
    ...sorted.map((i) => ({
      id: i.id,
      name: i.name?.[locale] ?? i.id,
      state: stateOf(i, wardrobe, worn),
    })),
  ];
}

/** The display name of a worn item, for the preview. */
export function wornName(id: string | undefined, locale: Locale): string | null {
  if (id === undefined) return null;
  return COSMETICS.find((i) => i.id === id)?.name?.[locale] ?? null;
}
