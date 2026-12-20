/** «Розмір тексту» in Settings (issue 107 decision 1): a slider 100–200 % with «−»/«+», read as «Розмір тексту, 150%». */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { SettingSlider } from './SettingRow.tsx';
import {
  setTextScale,
  TEXT_SCALE_MAX,
  TEXT_SCALE_MIN,
  TEXT_SCALE_STEP,
  useTextScale,
} from './textScale.ts';

export function TextScaleSetting() {
  const { t } = useI18n();
  const scale = useTextScale();
  const label = t('ui.settings.textScale');
  return (
    <SettingSlider
      testId="text-scale-setting"
      icon="text"
      label={label}
      min={TEXT_SCALE_MIN}
      max={TEXT_SCALE_MAX}
      step={TEXT_SCALE_STEP}
      value={scale}
      valueText={(v) => `${v}%`}
      onChange={setTextScale}
      downLabel={`${label} −`}
      upLabel={`${label} +`}
    />
  );
}
