/**
 * Where the player reads the operator's legal texts (legal audit 22.12, privacy G14, consumer A6). The texts live on
 * the studio site, one page per document and locale (`/terms/` in English, `/uk/terms/` in Ukrainian); the game only
 * links them, so a change to a text needs no game release, except a significant one: that also moves LEGAL_VERSION.
 */
import type { Locale } from '../i18n/i18n.ts';

export type LegalDoc = 'terms' | 'privacy' | 'refund';

export const LEGAL_SITE = 'https://ralevio.com';
/** The operator's contact address, the same one the policy and the terms give. */
export const OPERATOR_EMAIL = 'admin@ralevio.com';

/**
 * З513 (D773): the day the current significant change of the terms and the policy applies from (UTC). Set it when the
 * new texts are announced, at least 30 days ahead when they need it: the hub then tells each player once.
 */
export const LEGAL_VERSION = '2026-12-28';

export function legalUrl(doc: LegalDoc, locale: Locale): string {
  return `${LEGAL_SITE}${locale === 'uk' ? '/uk' : ''}/${doc}/`;
}
