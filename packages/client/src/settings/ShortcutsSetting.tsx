import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { setShortcutsOn, shortcutsOn } from './shortcuts.ts';
import { SettingSwitch } from './SettingRow.tsx';

/**
 * «Клавіші B і T» switch in Settings and the match menu (issue 106 decision 5, WCAG 2.1.4); the match reads it on every
 * key. Under it, the keys of the match (spec §25 З41, scenario audit r1 group 7 M6), without B and T when off.
 */

export function ShortcutsSetting() {
  const { t } = useI18n();
  const [on, setOn] = useState(() => shortcutsOn());
  return (
    <>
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
      <p className="rl-set-row rl-set-note" data-testid="keys-hint">
        {t(on ? 'ui.keys.hint' : 'ui.keys.hintOff')}
      </p>
    </>
  );
}
