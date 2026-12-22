/**
 * Where the player reads the operator's legal texts (legal audit 22.12, privacy G14, consumer A6). The texts live on
 * the studio site, one page per document and locale (`/terms/` in English, `/uk/terms/` in Ukrainian); the game only
 * links them, so a change to a text never needs a game release.
 */
import type { Locale } from '../i18n/i18n.ts';

export type LegalDoc = 'terms' | 'privacy' | 'refund';

export const LEGAL_SITE = 'https://ralevio.com';
/** The operator's contact address, the same one the policy and the terms give. */
export const OPERATOR_EMAIL = 'admin@ralevio.com';

export function legalUrl(doc: LegalDoc, locale: Locale): string {
  return `${LEGAL_SITE}${locale === 'uk' ? '/uk' : ''}/${doc}/`;
}
