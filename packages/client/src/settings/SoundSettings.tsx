/**
 * «Звук» (#91 decision 6, UX v2 §4.4): sound on/off, music and effects volume with «−» / «+» buttons (≥44 px, the
 * value read out by screen readers) and vibration. The sound switch stops music in one action (WCAG 1.4.2). On a
 * browser without vibration (iOS web) the switch reads «Візуальний сигнал» (D168). Same component in the match menu
 * and in Settings (#93).
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { soundStore, useSoundSettings } from '../audio/settings.ts';

const canVibrate = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

export function SoundSettings() {
  const { t } = useI18n();
  const s = useSoundSettings();
  const store = soundStore();
  const volume = (bus: 'music' | 'effects') => {
    const name = t(bus === 'music' ? 'ui.settings.music' : 'ui.settings.effects');
    const value = t('ui.settings.volumeValue', { value: String(s[bus]) });
    return (
      <div className="volume" role="group" aria-label={name}>
        <span>{name}</span>
        <button
          type="button"
          aria-label={t('ui.settings.volumeDown', { name })}
          disabled={s[bus] === 0}
          onClick={() => store.step(bus, -1)}
        >
          −
        </button>
        <output aria-live="polite">{value}</output>
        <button
          type="button"
          aria-label={t('ui.settings.volumeUp', { name })}
          disabled={s[bus] === 100}
          onClick={() => store.step(bus, 1)}
        >
          +
        </button>
      </div>
    );
  };
  return (
    <div className="settings-group" data-testid="sound-settings">
      <label>
        <input
          type="checkbox"
          checked={s.on}
          onChange={(e) => store.set({ on: e.currentTarget.checked })}
        />{' '}
        {t('ui.settings.sound')}
      </label>
      {volume('music')}
      {volume('effects')}
      <label>
        <input
          type="checkbox"
          checked={s.vibration}
          onChange={(e) => store.set({ vibration: e.currentTarget.checked })}
        />{' '}
        {t(canVibrate() ? 'ui.settings.vibration' : 'ui.settings.visualSignal')}
      </label>
    </div>
  );
}
