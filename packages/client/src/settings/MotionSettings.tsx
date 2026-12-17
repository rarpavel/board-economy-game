/**
 * «Анімації» and «Режим економії» (#89, UX v2 §4.4): two native lists, so the keyboard and screen readers work as
 * the platform does. The same component sits in the match menu and in Settings (#93), and both read one store.
 */
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import {
  ECONOMY_CHOICES,
  MOTION_CHOICES,
  motionStore,
  useMotionSettings,
  type EconomyChoice,
  type MotionChoice,
} from '../motion/settings.ts';

export function MotionSettings() {
  const { t } = useI18n();
  const s = useMotionSettings();
  return (
    <div className="settings-group" data-testid="motion-settings">
      <label>
        {t('ui.settings.motion')}{' '}
        <select
          value={s.choice}
          onChange={(e) => motionStore().setChoice(e.currentTarget.value as MotionChoice)}
        >
          {MOTION_CHOICES.map((c) => (
            <option key={c} value={c}>
              {t(`ui.settings.motion.${c}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('ui.settings.economy')}{' '}
        <select
          value={s.economyChoice}
          onChange={(e) => motionStore().setEconomy(e.currentTarget.value as EconomyChoice)}
        >
          {ECONOMY_CHOICES.map((c) => (
            <option key={c} value={c}>
              {t(`ui.settings.economy.${c}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
