/**
 * «Продовжуючи, ти приймаєш Умови користування і Політику приватності» with both names as links (legal audit 22.12,
 * privacy R2): shown where the first data leaves the device, so the player sees the texts at that moment. The sentence
 * comes from the catalogue with markers in place of the two names, so each language keeps its own word order.
 */
import { Fragment, type ReactNode } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { MessageKey } from '../i18n/i18n.ts';
import { legalUrl, type LegalDoc } from './links.ts';

const MARK = '\u0001';

export function LegalLink({
  doc,
  children,
}: {
  readonly doc: LegalDoc;
  readonly children: ReactNode;
}) {
  const { t, locale } = useI18n();
  // A new tab (screen readers hear so), so the first launch or the match keeps its place.
  return (
    <a
      className="rl-legal-link"
      href={legalUrl(doc, locale)}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <span className="visually-hidden"> {t('ui.legal.newTab')}</span>
    </a>
  );
}

const INLINE: Readonly<Record<'terms' | 'privacy', MessageKey>> = {
  terms: 'ui.legal.acceptTerms',
  privacy: 'ui.legal.acceptPrivacy',
};

export function AcceptTerms() {
  const { t } = useI18n();
  const text = t('ui.legal.accept', {
    terms: `${MARK}terms${MARK}`,
    privacy: `${MARK}privacy${MARK}`,
  });
  const parts = text.split(MARK);
  return (
    <p className="rl-legal-accept" data-testid="legal-accept">
      {parts.map((part, i) =>
        // Odd parts are the markers' names; anything else is text of the sentence.
        i % 2 === 1 && (part === 'terms' || part === 'privacy') ? (
          <LegalLink key={i} doc={part}>
            {t(INLINE[part])}
          </LegalLink>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </p>
  );
}
