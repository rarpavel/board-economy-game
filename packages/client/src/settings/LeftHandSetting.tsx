import { useI18n } from '../i18n/I18nProvider.tsx';
import { setLeftHand, useLeftHand } from './leftHand.ts';
import { SettingSwitch } from './SettingRow.tsx';

/** «Для лівої руки» switch in Settings (issue 104 decision 2). */

export function LeftHandSetting() {
  const { t } = useI18n();
  const on = useLeftHand();
  return (
    <SettingSwitch
      testId="left-hand-setting"
      icon="hand"
      label={t('ui.settings.leftHand')}
      checked={on}
      onChange={setLeftHand}
    />
  );
}
