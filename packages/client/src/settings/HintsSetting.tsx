/** «Підказки» switch in Settings (#96 decision 5); the next room joined uses it. */
import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { hintsOn, setHintsOn } from './hints.ts';

export function HintsSetting() {
  const { t } = useI18n();
  const [on, setOn] = useState(() => hintsOn());
  return (
    <div className="settings-group" data-testid="hints-setting">
      <label>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            const next = e.currentTarget.checked;
            setHintsOn(next);
            setOn(next);
          }}
        />{' '}
        {t('ui.settings.hints')}
      </label>
    </div>
  );
}
