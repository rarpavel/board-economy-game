/**
 * «Анімації» and «Режим економії» (#89, UX v2 §4.4): our list and segmented control (redesign S2), both built on
 * native semantics, so the keyboard and screen readers work as the platform does. The same component sits in the
 * match menu and in Settings (#93), and both read one store.
 */
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import {
  ECONOMY_CHOICES,
  MOTION_CHOICES,
  motionStore,
  useMotionSettings,
} from '../motion/settings.ts';
import { Segmented, Select } from '../ui/forms/index.ts';
import { SettingRow } from './SettingRow.tsx';

export function MotionSettings() {
  const { t } = useI18n();
  const s = useMotionSettings();
  const motion = t('ui.settings.motion');
  const economy = t('ui.settings.economy');
  return (
    <div className="rl-set-group" data-testid="motion-settings">
      <SettingRow icon="motion" label={motion}>
        <Select
          label={motion}
          hideLabel
          value={s.choice}
          options={MOTION_CHOICES.map((c) => ({
            value: c,
            label: t(`ui.settings.motion.${c}` as MessageKey),
          }))}
          onChange={(c) => motionStore().setChoice(c)}
        />
      </SettingRow>
      <SettingRow icon="leaf" label={economy}>
        <Segmented
          label={economy}
          hideLabel
          value={s.economyChoice}
          options={ECONOMY_CHOICES.map((c) => ({
            value: c,
            label: t(`ui.settings.economy.${c}` as MessageKey),
          }))}
          onChange={(c) => motionStore().setEconomy(c)}
        />
      </SettingRow>
    </div>
  );
}
