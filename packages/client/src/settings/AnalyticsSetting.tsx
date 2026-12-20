/**
 * Settings → «Приватність» → «Надсилати статистику гри» (issue 100 decision 4): the server's answer for this player; off
 * stops the events at once, even before the server confirms.
 */
import { useEffect, useState } from 'react';
import type { Analytics } from '../analytics/analytics.ts';
import { analytics } from '../analytics/instance.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';

export function AnalyticsSetting({ api = analytics() }: { readonly api?: Analytics }) {
  const { t } = useI18n();
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void api.serverConsent().then((c) => {
      if (live) setOn(c);
    });
    return () => {
      live = false;
    };
  }, [api]);

  if (on === null) return null;
  return (
    <fieldset className="settings-group" data-testid="privacy-settings">
      <legend>{t('ui.settings.privacy')}</legend>
      <label>
        <input
          type="checkbox"
          data-testid="analytics-setting"
          checked={on}
          disabled={busy}
          onChange={(e) => {
            const next = e.currentTarget.checked;
            setBusy(true);
            setFailed(false);
            // Off stops this device at once; a failed save says so, and the next toggle tries again.
            if (!next) setOn(false);
            void (next ? api.agree(false) : api.withdraw()).then((ok) => {
              setBusy(false);
              if (next && ok) setOn(true);
              if (!ok) setFailed(true);
            });
          }}
        />{' '}
        {t('ui.settings.analytics')}
      </label>
      {failed && (
        <p role="alert" className="notice">
          {t('ui.hub.noConnection')}
        </p>
      )}
    </fieldset>
  );
}
