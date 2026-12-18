/** «Клавіші B і T» switch in Settings (issue 106 decision 5, WCAG 2.1.4); the match reads it on every key. */
import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { setShortcutsOn, shortcutsOn } from './shortcuts.ts';

export function ShortcutsSetting() {
  const { t } = useI18n();
  const [on, setOn] = useState(() => shortcutsOn());
  return (
    <div className="settings-group" data-testid="shortcuts-setting">
      <label>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            const next = e.currentTarget.checked;
            setShortcutsOn(next);
            setOn(next);
          }}
        />{' '}
        {t('ui.settings.shortcuts')}
      </label>
    </div>
  );
}
