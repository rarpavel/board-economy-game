/**
 * Skin terms in UI strings (texts-v1 §9.1, D203): `term.*` belong to the skin, so on the match screen the room's pack
 * names the corners, the deck and the pass («Штиль» on the island, «Карантин документів» in Ukraine). The i18n
 * catalogue keeps the Ukrainian skin's values for screens without a pack.
 */
import { TERM_KEYS, type SkinManifest } from '@rollisle/skins';
import type { Locale, Translate } from '../i18n/i18n.ts';

export type SkinTerms = Readonly<Partial<Record<string, string>>>;

/** The pack's terms in the viewer's locale: its translation, its UK text for UK; null without a pack. */
export function skinTerms(skin: SkinManifest | null, locale: Locale): SkinTerms | null {
  if (skin === null) return null;
  const out: Record<string, string> = {};
  for (const k of TERM_KEYS) {
    const v = locale === 'uk' ? (skin.locales.uk?.[k] ?? skin.terms[k]) : skin.locales[locale]?.[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** `t` with `term.*` answered by the pack where it has them. */
export function withSkinTerms(t: Translate, terms: SkinTerms | null): Translate {
  if (terms === null) return t;
  return (key, values) =>
    key.startsWith('term.') ? (terms[key] ?? t(key, values)) : t(key, values);
}
