import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { hintsOn, setHintsOn } from './hints.ts';
import { SettingSwitch } from './SettingRow.tsx';

/** «Підказки» switch in Settings (#96 decision 5); the next room joined uses it. */

export function HintsSetting() {
  const { t } = useI18n();
  const [on, setOn] = useState(() => hintsOn());
  return (
    <SettingSwitch
      testId="hints-setting"
      icon="bulb"
      label={t('ui.settings.hints')}
      checked={on}
      onChange={(next) => {
        setHintsOn(next);
        setOn(next);
      }}
    />
  );
}
