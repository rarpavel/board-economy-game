/**
 * Settings → «Додати Rollisle на екран» (spec §25 З800): the way back to installing after «Не зараз» on the hub. Shown
 * only while the browser can install; on iPhone the steps are in «Сповіщення» already.
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { markInstallAnswered, promptInstall, useInstallWay } from '../push/install.ts';
import { Button } from '../ui/index.ts';

export function InstallSetting() {
  const { t } = useI18n();
  if (useInstallWay() !== 'prompt') return null;
  return (
    <div className="rl-set-card">
      <div className="rl-set-row rl-set-row--action">
        <Button
          data-testid="install-setting"
          onClick={() => {
            markInstallAnswered();
            void promptInstall();
          }}
        >
          {t('ui.install.settings')}
        </Button>
      </div>
    </div>
  );
}
