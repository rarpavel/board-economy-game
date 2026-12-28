/** Settings → «Є новіша версія застосунку» (spec §25 З760): only in an app from a file, only when there is a newer one. */
import { APP_FILES, newerAppPage, type AppFiles } from '../app/appUpdate.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Icon } from '../ui/icon/index.ts';
import { SettingName } from './SettingRow.tsx';

export function AppUpdateSetting({ files = APP_FILES }: { readonly files?: AppFiles | null }) {
  const { t } = useI18n();
  const page = newerAppPage(navigator.userAgent, files);
  if (page === null) return null;
  return (
    <div className="rl-set-card" data-testid="app-update">
      <a className="rl-set-row rl-set-link" href={page} target="_blank" rel="noopener noreferrer">
        <SettingName icon="bolt" label={t('ui.appUpdate.title')} />
        <span className="visually-hidden">{t('ui.legal.newTab')}</span>
        <Icon name="external" size={18} className="rl-set-link-arrow" />
      </a>
      <p className="rl-set-row rl-set-note">{t('ui.appUpdate.note')}</p>
    </div>
  );
}
