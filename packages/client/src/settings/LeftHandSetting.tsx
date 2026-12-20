/** «Для лівої руки» switch in Settings (issue 104 decision 2). */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { setLeftHand, useLeftHand } from './leftHand.ts';

export function LeftHandSetting() {
  const { t } = useI18n();
  const on = useLeftHand();
  return (
    <div className="settings-group" data-testid="left-hand-setting">
      <label>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => setLeftHand(e.currentTarget.checked)}
        />{' '}
        {t('ui.settings.leftHand')}
      </label>
    </div>
  );
}
