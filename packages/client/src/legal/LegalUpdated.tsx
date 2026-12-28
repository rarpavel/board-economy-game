/**
 * A new version of the terms and the policy (spec §25 З513, D773): on the hub, so never during a match, with its date
 * and both links, once per version on this device. It informs and asks for no new consent.
 */
import { Fragment, useState } from 'react';
import { deviceStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button } from '../ui/index.ts';
import '../account/account.css';
import { LegalLink } from './AcceptTerms.tsx';
import { LEGAL_VERSION } from './links.ts';
import { legalSeen, markLegalSeen } from './seen.ts';

const MARK = '\u0001';

export function LegalUpdated({ hidden = false }: { readonly hidden?: boolean }) {
  const { t, locale } = useI18n();
  const [seen, setSeen] = useState(() => legalSeen(deviceStorage()));
  if (hidden || seen) return null;
  const parts = t('ui.legal.updated', {
    terms: `${MARK}terms${MARK}`,
    privacy: `${MARK}privacy${MARK}`,
    date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(LEGAL_VERSION),
    ),
  }).split(MARK);
  return (
    <section className="rl-card rl-legal-updated" data-testid="legal-updated">
      <p>
        {parts.map((part, i) =>
          i % 2 === 1 && (part === 'terms' || part === 'privacy') ? (
            <LegalLink key={i} doc={part}>
              {t(part === 'terms' ? 'ui.legal.terms' : 'ui.legal.privacy')}
            </LegalLink>
          ) : (
            <Fragment key={i}>{part}</Fragment>
          ),
        )}
      </p>
      <Button
        variant="text"
        data-testid="legal-updated-ok"
        onClick={() => {
          markLegalSeen(deviceStorage());
          setSeen(true);
        }}
      >
        {t('ui.account.ok')}
      </Button>
    </section>
  );
}
