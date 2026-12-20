/**
 * «Звук» (#91 decision 6, UX v2 §4.4; redesign S2): sound on/off, music and effects volume as a slider between «−» and
 * «+» buttons (≥44 px, the value read out by screen readers) and vibration. The sound switch stops music in one action
 * (WCAG 1.4.2). On a browser without vibration (iOS web) the switch reads «Візуальний сигнал» (D168). Same component
 * in the match menu and in Settings (#93).
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { soundStore, useSoundSettings, VOLUME_STEP } from '../audio/settings.ts';
import { SettingSlider, SettingSwitch } from './SettingRow.tsx';

const canVibrate = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

export function SoundSettings() {
  const { t } = useI18n();
  const s = useSoundSettings();
  const store = soundStore();
  const volume = (bus: 'music' | 'effects') => {
    const name = t(bus === 'music' ? 'ui.settings.music' : 'ui.settings.effects');
    return (
      <SettingSlider
        icon={bus === 'music' ? 'music' : 'bolt'}
        label={name}
        min={0}
        max={100}
        step={VOLUME_STEP}
        value={s[bus]}
        valueText={(v) => t('ui.settings.volumeValue', { value: String(v) })}
        onChange={(v) => store.set({ [bus]: v })}
        onStep={(dir) => store.step(bus, dir)}
        downLabel={t('ui.settings.volumeDown', { name })}
        upLabel={t('ui.settings.volumeUp', { name })}
      />
    );
  };
  return (
    <div className="rl-set-group" data-testid="sound-settings">
      <SettingSwitch
        icon="sound"
        label={t('ui.settings.sound')}
        checked={s.on}
        onChange={(on) => store.set({ on })}
      />
      {volume('music')}
      {volume('effects')}
      <SettingSwitch
        icon="vibrate"
        label={t(canVibrate() ? 'ui.settings.vibration' : 'ui.settings.visualSignal')}
        checked={s.vibration}
        onChange={(vibration) => store.set({ vibration })}
      />
    </div>
  );
}
