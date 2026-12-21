/**
 * Skin terms in UI strings (texts-v1 §9.1, D203): `term.*` belong to the skin, so on the match screen the room's pack
 * names the corners, the deck and the pass («Штиль» on the island, «Карантин документів» in Ukraine), and the deck's
 * `card.N.title|text|opt1|opt2` are the pack's too («Улов дня» instead of «Путівник»). The i18n catalogue holds none of
 * them (issue 84 decision 3): screens without a room pack read the Ukrainian pack the client ships (i18n/skinFallback.ts).
 */
import { TERM_KEYS, type SkinManifest } from '@rollisle/skins';
import type { Locale, MessageValues, Translate } from '../i18n/i18n.ts';

export type SkinTerms = Readonly<Partial<Record<string, string>>>;

/** The parts of a pack that hold `term.*` and `card.*`. */
export type SkinTextSource = Pick<SkinManifest, 'terms' | 'cards' | 'locales'>;

/** Keys the skin owns and the client catalogue does not hold (texts-v1 §9.1). */
export function isSkinKey(key: string): boolean {
  return key.startsWith('term.') || key.startsWith('card.');
}

/** The pack's terms in the viewer's locale: its translation, its UK text for UK; null without a pack. */
export function skinTerms(skin: SkinTextSource | null, locale: Locale): SkinTerms | null {
  if (skin === null) return null;
  const out: Record<string, string> = {};
  for (const k of TERM_KEYS) {
    const v = locale === 'uk' ? (skin.locales.uk?.[k] ?? skin.terms[k]) : skin.locales[locale]?.[k];
    if (v !== undefined) out[k] = v;
  }
  for (const [id, card] of Object.entries(skin.cards)) {
    for (const part of CARD_PARTS) {
      const k = `card.${id}.${part}`;
      const v = locale === 'uk' ? (skin.locales.uk?.[k] ?? card[part]) : skin.locales[locale]?.[k];
      if (v !== undefined) out[k] = v;
    }
  }
  return out;
}

const CARD_PARTS = ['title', 'text', 'opt1', 'opt2'] as const;
const PLACEHOLDER = /\{([\w.]+)\}/g;

/** Pack strings carry only plain `{amount}`, `{cell}`, `{term.pass}` (texts-v1 §5.6): no plurals, no ICU. */
export function fill(source: string, values: MessageValues | undefined): string {
  return source.replace(PLACEHOLDER, (whole, name: string) => {
    const v = values?.[name];
    return v === undefined ? whole : String(v);
  });
}

/** `t` with `term.*` and `card.*` answered by the pack where it has them. */
export function withSkinTerms(t: Translate, terms: SkinTerms | null): Translate {
  if (terms === null) return t;
  return (key, values) => {
    const own = isSkinKey(key) ? terms[key] : undefined;
    return own === undefined ? t(key, values) : fill(own, values);
  };
}

/**
 * A lasting card's badge line (`card.N.badge`, texts-v1 §9.1) in the viewer's locale: its translation, its UK text
 * for UK; null without a pack or a badge. The plaza badge of a global event (island plan I-M7) shows it.
 */
export function skinCardBadge(
  skin: SkinTextSource | null,
  cardId: string,
  locale: Locale,
): string | null {
  if (skin === null) return null;
  const k = `card.${cardId}.badge`;
  const v =
    locale === 'uk'
      ? (skin.locales.uk?.[k] ?? skin.cards[cardId]?.badge)
      : skin.locales[locale]?.[k];
  return v ?? null;
}
