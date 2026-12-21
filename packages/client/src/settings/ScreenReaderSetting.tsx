import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { screenReaderOn, setScreenReaderOn } from './screenReader.ts';
import { SettingSwitch } from './SettingRow.tsx';

/** «Я користуюсь скрінрідером» switch in Settings (issue 106 decision 7; D209): personal ×2 timers in matches. */

export function ScreenReaderSetting({
  onTurnOn,
}: {
  /** Island plan I-A3 (О10, D224): in a match, turning it on asks the room for the ×2 timers at once. */
  onTurnOn?: () => void;
} = {}) {
  const { t } = useI18n();
  const [on, setOn] = useState(() => screenReaderOn());
  return (
    <SettingSwitch
      testId="screen-reader-setting"
      icon="eye"
      label={t('ui.settings.screenReader')}
      checked={on}
      onChange={(next) => {
        setScreenReaderOn(next);
        setOn(next);
        if (next) onTurnOn?.();
      }}
    />
  );
}
