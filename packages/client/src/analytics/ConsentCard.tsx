/**
 * Consent card C24 (issue 100 decisions 4–5, texts-v1 §4.65): on the hub after onboarding, while the answer is pending.
 * Two buttons of equal weight; nothing leaves the device before «Погодитися». Hidden while the hub shows the solo
 * fork (#95), so the first game is not interrupted; the events of that game wait in the buffer.
 */
import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { LegalLink } from '../legal/AcceptTerms.tsx';
import { Banner, Button } from '../ui/index.ts';
import '../onboarding/onboarding.css';
import type { Analytics } from './analytics.ts';
import { analytics } from './instance.ts';
import { useConsent } from './useConsent.ts';

export function ConsentCard({
  hidden = false,
  api = analytics(),
}: {
  readonly hidden?: boolean;
  readonly api?: Analytics;
}) {
  const { t } = useI18n();
  const consent = useConsent(api);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (hidden || consent !== 'pending') return null;
  return (
    <section
      className="rl-card play-option fork-card rl-consent"
      aria-labelledby="consent-h"
      data-testid="consent-card"
    >
      <h2 id="consent-h">{t('ui.consent.title')}</h2>
      <p className="meta">{t('ui.consent.text')}</p>
      <p className="meta">
        <LegalLink doc="privacy">{t('ui.legal.consentMore')}</LegalLink>
      </p>
      {failed && (
        <Banner tone="hint" role="alert">
          {t('ui.hub.noConnection')}
        </Banner>
      )}
      <div className="rl-consent-actions">
        <Button
          disabled={busy}
          data-testid="consent-agree"
          onClick={() => {
            setBusy(true);
            setFailed(false);
            void api.agree(true).then((ok) => {
              setBusy(false);
              if (!ok) setFailed(true);
            });
          }}
        >
          {t('ui.consent.agree')}
        </Button>
        <Button disabled={busy} data-testid="consent-later" onClick={() => api.later()}>
          {t('ui.consent.later')}
        </Button>
      </div>
    </section>
  );
}
