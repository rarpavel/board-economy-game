import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { setShortcutsOn, shortcutsOn } from './shortcuts.ts';
import { SettingSwitch } from './SettingRow.tsx';

/** «Клавіші B і T» switch in Settings (issue 106 decision 5, WCAG 2.1.4); the match reads it on every key. */

export function ShortcutsSetting() {
  const { t } = useI18n();
  const [on, setOn] = useState(() => shortcutsOn());
  return (
    <SettingSwitch
      testId="shortcuts-setting"
      icon="key"
      label={t('ui.settings.shortcuts')}
      checked={on}
      onChange={(next) => {
        setShortcutsOn(next);
        setOn(next);
      }}
    />
  );
}
