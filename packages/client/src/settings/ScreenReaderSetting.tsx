/** «Я користуюсь скрінрідером» switch in Settings (issue 106 decision 7; D209): personal ×2 timers in matches. */
import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { screenReaderOn, setScreenReaderOn } from './screenReader.ts';

export function ScreenReaderSetting() {
  const { t } = useI18n();
  const [on, setOn] = useState(() => screenReaderOn());
  return (
    <div className="settings-group" data-testid="screen-reader-setting">
      <label>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            const next = e.currentTarget.checked;
            setScreenReaderOn(next);
            setOn(next);
          }}
        />{' '}
        {t('ui.settings.screenReader')}
      </label>
    </div>
  );
}
