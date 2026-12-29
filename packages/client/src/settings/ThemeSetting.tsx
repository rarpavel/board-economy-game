import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Select } from '../ui/forms/index.ts';
import { SettingRow } from './SettingRow.tsx';
import { setTheme, themeChoicesHere, useThemeChoice } from './theme.ts';

/** «Тема» in Settings (spec §25 З920). */
export function ThemeSetting() {
  const { t } = useI18n();
  const choice = useThemeChoice();
  const label = t('ui.settings.theme');
  return (
    <SettingRow icon="palette" label={label} testId="theme-setting">
      <Select
        label={label}
        hideLabel
        value={choice}
        options={themeChoicesHere().map((c) => ({
          value: c,
          label: t(`ui.settings.theme.${c}` as MessageKey),
        }))}
        onChange={setTheme}
      />
    </SettingRow>
  );
}
