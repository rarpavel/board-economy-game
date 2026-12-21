/**
 * Settings → «Приватність» → «Надсилати статистику гри» (issue 100 decision 4): the server's answer for this player; off
 * stops the events at once, even before the server confirms.
 */
import { useEffect, useState } from 'react';
import type { Analytics } from '../analytics/analytics.ts';
import { analytics } from '../analytics/instance.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { SettingSwitch } from './SettingRow.tsx';
import { Banner } from '../ui/index.ts';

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
    <fieldset className="rl-set-sec" data-testid="privacy-settings">
      <legend className="rl-set-sec-title">{t('ui.settings.privacy')}</legend>
      <div className="rl-set-card">
        <SettingSwitch
          icon="chat"
          label={t('ui.settings.analytics')}
          inputTestId="analytics-setting"
          checked={on}
          disabled={busy}
          onChange={(next) => {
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
        />
      </div>
      {failed && (
        <Banner tone="hint" role="alert">
          {t('ui.hub.noConnection')}
        </Banner>
      )}
    </fieldset>
  );
}
