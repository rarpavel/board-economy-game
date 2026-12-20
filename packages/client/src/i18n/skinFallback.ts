/**
 * Skin texts before a room pack loads (issue 84 decision 3): `term.*` and `card.*` are the skin's, not the catalogue's,
 * so screens without a room pack (hub, «План» outside a match, the moments before the pack arrives) read the Ukrainian
 * pack the client draws by default. Only `terms`, `cards` and `locales` of the manifest reach the bundle.
 */
import { cards, locales, terms } from '@rollisle/skins/packs/ua/1.1.0/manifest.json';
import { skinTerms, type SkinTerms } from '../skin/terms.ts';
import type { Locale } from './i18n.ts';

/** The pack version above; skinFallback.test.ts keeps it the version the client draws (DEV_SKIN_URL). */
export const FALLBACK_SKIN_VERSION = '1.1.0';

const source = { terms, cards, locales };

export const FALLBACK_SKIN_TERMS: Readonly<Record<Locale, SkinTerms>> = {
  uk: skinTerms(source, 'uk') ?? {},
  en: skinTerms(source, 'en') ?? {},
};
