/**
 * Settings from the hub (#93 decision 1, UX v2 §4.4; redesign S2, mock «Налаштування»): cards by section (Звук, Гра,
 * Доступність, then Сповіщення and Приватність, which hide themselves without a server answer, and Документи), with the line B
 * controls instead of the browser's. The sound and animation rows are the same components as in the match menu, so
 * both read one store. «Рівень ботів» is #97. «Як грати» is the glossary (#96).
 * «Назад» and Esc go back to the hub (decision 6); an open list takes its own Esc first.
 */
import { useEffect } from 'react';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { LOCALE_CHOICES, localeStore, useLocaleChoice } from '../i18n/localeSettings.ts';
import { MotionSettings } from '../settings/MotionSettings.tsx';
import { SoundSettings } from '../settings/SoundSettings.tsx';
import { TransferSession } from '../settings/TransferSession.tsx';
import { HowToPlay } from '../glossary/HowToPlay.tsx';
import { AppUpdateSetting } from '../settings/AppUpdateSetting.tsx';
import { AnalyticsSetting } from '../settings/AnalyticsSetting.tsx';
import { HelpSetting } from '../settings/HelpSetting.tsx';
import { InstallSetting } from '../settings/InstallSetting.tsx';
import { LegalSetting } from '../settings/LegalSetting.tsx';
import { BotLevelSetting } from '../settings/BotLevelSetting.tsx';
import { HintsSetting } from '../settings/HintsSetting.tsx';
import { NotificationsSetting } from '../settings/NotificationsSetting.tsx';
import { OnlineStatusSetting } from '../settings/OnlineStatusSetting.tsx';
import { ScreenReaderSetting } from '../settings/ScreenReaderSetting.tsx';
import { LeftHandSetting } from '../settings/LeftHandSetting.tsx';
import { ThemeSetting } from '../settings/ThemeSetting.tsx';
import { TextScaleSetting } from '../settings/TextScaleSetting.tsx';
import { ShortcutsSetting } from '../settings/ShortcutsSetting.tsx';
import { SettingRow } from '../settings/SettingRow.tsx';
import { Section } from '../settings/Section.tsx';
import { Select } from '../ui/forms/index.ts';
import { TopBar } from '../ui/nav/index.ts';

function LanguageSetting() {
  const { t } = useI18n();
  const choice = useLocaleChoice();
  const label = t('ui.settings.language');
  return (
    <SettingRow icon="globe" label={label} testId="locale-settings">
      <Select
        label={label}
        hideLabel
        value={choice}
        options={LOCALE_CHOICES.map((c) => ({
          value: c,
          label: t(`ui.settings.language.${c}` as MessageKey),
        }))}
        onChange={(c) => localeStore().set(c)}
      />
    </SettingRow>
  );
}

export function Settings({ onBack }: { readonly onBack: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  return (
    <main className="screen settings" data-testid="settings">
      <TopBar title={t('ui.settings.title')} onBack={onBack} backLabel={t('ui.room.back')} />
      {/* Menus clarity audit r1 M6, Low: «Як грати» on its own card at the top, not at the bottom under the legal documents
          with the transfer text reading as its description. */}
      <div className="rl-set-card rl-set-card--more">
        <HowToPlay />
      </div>
      <AppUpdateSetting />
      <Section title={t('ui.settings.sound')}>
        <SoundSettings />
      </Section>
      <Section title={t('ui.settings.section.game')}>
        <LanguageSetting />
        <MotionSettings />
        <HintsSetting />
        <BotLevelSetting />
        <ShortcutsSetting />
        <OnlineStatusSetting />
      </Section>
      <Section title={t('ui.settings.section.a11y')}>
        <ThemeSetting />
        <TextScaleSetting />
        <LeftHandSetting />
        <ScreenReaderSetting />
      </Section>
      <InstallSetting />
      <NotificationsSetting />
      <AnalyticsSetting />
      <HelpSetting />
      <LegalSetting />
      <div className="rl-set-card rl-set-card--more">
        <TransferSession />
      </div>
    </main>
  );
}
