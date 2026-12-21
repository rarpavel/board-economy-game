/** The name of a cosmetic item as «Скіни» shows it (shared with the checkout return page). */
import type { CosmeticItem } from '@rollisle/skins';
import type { createTranslator, Locale } from '../i18n/i18n.ts';
import { skinName } from '../og/og.ts';

export function itemName(
  t: ReturnType<typeof createTranslator>,
  locale: Locale,
  item: CosmeticItem,
): string {
  const own = item.name?.[locale];
  if (own !== undefined) return own;
  if (item.class === 'skin') return skinName(t, item.id);
  // The base pawn set and dice have no name of their own: they are the standard look (as in «Профіль → Вигляд»).
  return item.source.kind === 'base' ? t('ui.appearance.default') : item.id;
}
