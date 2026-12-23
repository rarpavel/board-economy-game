/**
 * UI redesign M2 (plan, decision 6): «☰» in the match HUD opens the menu with what is not part of a turn: sound,
 * the labels' density, animations, accessibility (text size, left hand, screen reader), «Як грати», then «Здатися»
 * and «Вийти». Each of the two asks first in a
 * ConfirmModal with its consequence (texts-v1 `ui.match.*Info`), in place of the inline consequence card. Every layout
 * has it since M4b: in the phone and tablet frame it sits in the HUD, on desktop and a sideways tablet it heads the panel.
 */
import { useEffect, useState } from 'react';
import type { Config } from '../board/model.ts';
import { LabelDensity } from '../board/LabelDensity.tsx';
import { HowToPlay } from '../glossary/HowToPlay.tsx';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Section } from '../settings/Section.tsx';
import { MotionSettings } from '../settings/MotionSettings.tsx';
import { SoundSettings } from '../settings/SoundSettings.tsx';
import { SettingRow } from '../settings/SettingRow.tsx';
import { ScreenReaderSetting } from '../settings/ScreenReaderSetting.tsx';
import { TextScaleSetting } from '../settings/TextScaleSetting.tsx';
import { LeftHandSetting } from '../settings/LeftHandSetting.tsx';
import { Icon } from '../ui/icon/index.ts';
import { ConfirmModal, SheetOverlay } from '../ui/overlay/index.ts';

type Ask = 'none' | 'surrender' | 'leave';

export interface MatchMenuProps {
  readonly config: Config | null;
  /** The own seat still plays: «Здатися» is shown. */
  readonly playing: boolean;
  /** The match still runs: «Вийти» is shown, also to a seat that is already out (default: as `playing`). */
  readonly running?: boolean;
  /** The labels' density row; off where the board's own controls already show it (desktop zoom corner). */
  readonly withLabels?: boolean;
  /** Desktop and a sideways tablet: the menu opens as a panel under «☰» at the right edge, not a bottom sheet. */
  readonly side?: boolean;
  readonly onSurrender: () => void;
  readonly onLeave: () => void;
  /** Island plan I-A3 (О10, D224): «Я користуюсь скрінрідером» turned on in the match asks for the ×2 timers. */
  readonly onA11yTempo?: () => void;
}

export function MatchMenu({
  config,
  playing,
  running = playing,
  withLabels = true,
  side = false,
  onSurrender,
  onLeave,
  onA11yTempo,
}: MatchMenuProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<Ask>('none');
  const labels = t('ui.board.labels');
  // The modal closes first and gives focus back to the sheet; the sheet closes on the next render and gives it to «☰».
  const [closeSheet, setCloseSheet] = useState(false);
  useEffect(() => {
    if (!closeSheet) return;
    setCloseSheet(false);
    setOpen(false);
  }, [closeSheet]);
  const confirm = (): void => {
    const what = ask;
    setAsk('none');
    setCloseSheet(true);
    if (what === 'surrender') onSurrender();
    else if (what === 'leave') onLeave();
  };
  return (
    <>
      <button
        type="button"
        className="match-menu-open"
        aria-label={t('ui.menu.open')}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="menu-open"
        onClick={() => setOpen(true)}
      >
        <Icon name="menu" size={22} />
      </button>
      <SheetOverlay
        open={open}
        onClose={() => setOpen(false)}
        title={t('ui.menu.open')}
        closeLabel={t('ui.menu.close')}
        size="tall"
        placement={side ? 'side' : 'bottom'}
        testId="match-menu"
      >
        {/* Scenario audit r1 group 5 H5: «Як грати» was last, under the sound and motion settings; it comes first. */}
        <div className="rl-set-card rl-set-card--more">
          <HowToPlay config={config} dialog />
        </div>
        <Section title={t('ui.settings.sound')}>
          <SoundSettings />
        </Section>
        <Section title={t('ui.settings.section.game')}>
          {withLabels && (
            <SettingRow icon="text" label={labels} wide>
              <LabelDensity />
            </SettingRow>
          )}
          <MotionSettings />
        </Section>
        {/* Scenario audit r1 group 7 H2: text size and the left hand change here too, without leaving the match. */}
        <Section title={t('ui.settings.section.a11y')}>
          <TextScaleSetting />
          <LeftHandSetting />
          <ScreenReaderSetting {...(onA11yTempo === undefined ? {} : { onTurnOn: onA11yTempo })} />
        </Section>
        {running && (
          <div className="match-menu-exit">
            {playing && (
              <button type="button" className="rl-btn2" onClick={() => setAsk('surrender')}>
                <Icon name="flag" />
                {t('ui.match.surrender')}
              </button>
            )}
            <button type="button" className="rl-btn2" onClick={() => setAsk('leave')}>
              <Icon name="exit" />
              {t('ui.match.leave')}
            </button>
          </div>
        )}
      </SheetOverlay>
      <ConfirmModal
        open={ask !== 'none'}
        title={ask === 'leave' ? t('ui.match.leave') : t('ui.match.surrender')}
        description={ask === 'leave' ? t('ui.match.leaveInfo') : t('ui.match.surrenderInfo')}
        confirmLabel={ask === 'leave' ? t('ui.match.leave') : t('ui.match.surrender')}
        cancelLabel={t('ui.match.cancel')}
        onConfirm={confirm}
        onCancel={() => setAsk('none')}
        danger
        testId="match-confirm"
      />
    </>
  );
}
