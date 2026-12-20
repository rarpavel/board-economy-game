/** «Розмір тексту» in Settings (issue 107 decision 1): a slider 100–200 % with «−»/«+», read as «Розмір тексту, 150%». */
import { useId } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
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
  const id = useId();
  const label = t('ui.settings.textScale');
  return (
    <div className="settings-group text-scale" data-testid="text-scale-setting">
      <label htmlFor={id}>{label}</label>
      <div className="text-scale-row">
        <button
          type="button"
          className="rl-btn2"
          aria-label={`${label} −`}
          disabled={scale <= TEXT_SCALE_MIN}
          onClick={() => setTextScale(scale - TEXT_SCALE_STEP)}
        >
          −
        </button>
        <input
          id={id}
          type="range"
          min={TEXT_SCALE_MIN}
          max={TEXT_SCALE_MAX}
          step={TEXT_SCALE_STEP}
          value={scale}
          aria-valuetext={`${scale}%`}
          onChange={(e) => setTextScale(Number(e.currentTarget.value))}
        />
        <button
          type="button"
          className="rl-btn2"
          aria-label={`${label} +`}
          disabled={scale >= TEXT_SCALE_MAX}
          onClick={() => setTextScale(scale + TEXT_SCALE_STEP)}
        >
          +
        </button>
        <output aria-live="polite">{scale}%</output>
      </div>
    </div>
  );
}
