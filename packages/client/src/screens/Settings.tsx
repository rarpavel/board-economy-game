/**
 * Settings from the hub (#93 decision 1, UX v2 §4.4): language, sound (#91) and animations (#89). The sound and
 * animation groups are the same components as in the match menu, so both read one store. «Рівень ботів» is #97.
 * Rows that need features still to come (auto end of turn D40) land with those features. «Як грати» is the glossary (#96).
 * «Назад» and Esc go back to the hub (decision 6).
 */
import { useEffect } from 'react';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import {
  LOCALE_CHOICES,
  localeStore,
  useLocaleChoice,
  type LocaleChoice,
} from '../i18n/localeSettings.ts';
import { MotionSettings } from '../settings/MotionSettings.tsx';
import { SoundSettings } from '../settings/SoundSettings.tsx';
import { TransferSession } from '../settings/TransferSession.tsx';
import { HowToPlay } from '../glossary/HowToPlay.tsx';
import { AnalyticsSetting } from '../settings/AnalyticsSetting.tsx';
import { BotLevelSetting } from '../settings/BotLevelSetting.tsx';
import { HintsSetting } from '../settings/HintsSetting.tsx';
import { NotificationsSetting } from '../settings/NotificationsSetting.tsx';
import { OnlineStatusSetting } from '../settings/OnlineStatusSetting.tsx';
import { ScreenReaderSetting } from '../settings/ScreenReaderSetting.tsx';
import { LeftHandSetting } from '../settings/LeftHandSetting.tsx';
import { TextScaleSetting } from '../settings/TextScaleSetting.tsx';
import { ShortcutsSetting } from '../settings/ShortcutsSetting.tsx';
import { Button } from '../ui/index.ts';

export function Settings({ onBack }: { readonly onBack: () => void }) {
  const { t } = useI18n();
  const choice = useLocaleChoice();
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  return (
    <main className="screen settings" data-testid="settings">
      <header className="settings-head">
        <Button variant="text" onClick={onBack}>
          {t('ui.room.back')}
        </Button>
        <h1>{t('ui.settings.title')}</h1>
      </header>
      <div className="settings-group" data-testid="locale-settings">
        <label>
          {t('ui.settings.language')}{' '}
          <select
            value={choice}
            onChange={(e) => localeStore().set(e.currentTarget.value as LocaleChoice)}
          >
            {LOCALE_CHOICES.map((c) => (
              <option key={c} value={c}>
                {t(`ui.settings.language.${c}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <SoundSettings />
      <MotionSettings />
      <HintsSetting />
      <BotLevelSetting />
      <NotificationsSetting />
      <OnlineStatusSetting />
      <AnalyticsSetting />
      <ShortcutsSetting />
      <ScreenReaderSetting />
      <LeftHandSetting />
      <TextScaleSetting />
      <HowToPlay />
      <TransferSession />
    </main>
  );
}
