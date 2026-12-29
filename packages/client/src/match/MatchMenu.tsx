/**
 * UI redesign M2 (plan, decision 6): «☰» in the match HUD opens the menu with what is not part of a turn: sound,
 * the labels' density, animations, accessibility (text size, left hand, screen reader), «Як грати», then «Здатися»
 * and «Вийти». Each of the two asks first in a
 * ConfirmModal with its consequence (texts-v1 `ui.match.*Info`), in place of the inline consequence card. Every layout
 * has it since M4b: in the phone and tablet frame it sits in the HUD, on desktop and a sideways tablet it heads the panel.
 */
import { WatchAllow, type Watching } from './WatchAllow.tsx';
import { surrenderInfoKey } from './surrenderInfo.ts';
import { useEffect, useState } from 'react';
import type { Config } from '../board/model.ts';
import type { SkinManifest } from '@rollisle/skins';
import { LabelDensity } from '../board/LabelDensity.tsx';
import { HowToPlay } from '../glossary/HowToPlay.tsx';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Section } from '../settings/Section.tsx';
import { MotionSettings } from '../settings/MotionSettings.tsx';
import { ReportProblem } from '../settings/ReportProblem.tsx';
import { TransferSession } from '../settings/TransferSession.tsx';
import { SoundSettings } from '../settings/SoundSettings.tsx';
import { SettingRow } from '../settings/SettingRow.tsx';
import { ScreenReaderSetting } from '../settings/ScreenReaderSetting.tsx';
import { TextScaleSetting } from '../settings/TextScaleSetting.tsx';
import { LeftHandSetting } from '../settings/LeftHandSetting.tsx';
import { ShortcutsSetting } from '../settings/ShortcutsSetting.tsx';
import { Button } from '../ui/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { ConfirmModal, SheetOverlay } from '../ui/overlay/index.ts';

type Ask = 'none' | 'surrender' | 'leave';

export interface MatchMenuProps {
  readonly config: Config | null;
  /** The match's pack, for the board names in «Як грати». */
  readonly skin?: SkinManifest | null;
  /** The own seat still plays: «Здатися» is shown. */
  readonly playing: boolean;
  /** The match still runs: «Вийти» is shown, also to a seat that is already out (default: as `playing`). */
  readonly running?: boolean;
  /**
   * Scenario audit r1 group 2 H5: the own seat is already out (surrendered or bankrupt): «Вийти» says that leaving
   * changes nothing, not the warning for a player who still plays.
   */
  readonly out?: boolean;
  /** The labels' density row; off where the board's own controls already show it (desktop zoom corner). */
  readonly withLabels?: boolean;
  /** Desktop and a sideways tablet: the menu opens as a panel under «☰» at the right edge, not a bottom sheet. */
  readonly side?: boolean;
  /** Retention audit M6: the only person against bots; closing the game pauses the match for 30 min (solo pause). */
  readonly soloPause?: boolean;
  /** The match round: from round 5 a surrender earns XP for the rounds played (D150), so «XP 0» is not said. */
  readonly round?: number | undefined;
  /** Spec §25 З950: leaving ends the challenge; «Здатися» would be the same thing twice. */
  readonly challenge?: boolean;
  /** Spec §25 З980: the match runs on this device; leaving keeps it here to go on with later. */
  readonly device?: boolean;
  /** З1000: several people on this device; it may be nobody's for a moment, and the match is still theirs to leave. */
  readonly together?: boolean;
  readonly onSurrender: () => void;
  readonly onLeave: () => void;
  /** Island plan I-A3 (О10, D224): «Я користуюсь скрінрідером» turned on in the match asks for the ×2 timers. */
  readonly onA11yTempo?: () => void;
  /**
   * Scenario audit r1 group 4 H1: «Покликати друга» is findable from «☰», not only in a bot's avatar card. The bot
   * seats a friend can take now (from `callableSeats`), each with the name shown on its chip.
   */
  readonly callSeats?: readonly { readonly seat: number; readonly name: string }[];
  readonly onCallFriend?: (seat: number) => void;
  /** «Реванш разом» once the window for a bot's seat is over (D19), with why the seat can't be given now. */
  readonly onRematchTogether?: () => void;
  /** З930: friends watching; null = this room has none of it. */
  readonly watching?: Watching | null;
  readonly onWatch?: (allowed: boolean) => void;
}

/** The history entry the match keeps while the player plays (З429). */
const MATCH_GUARD = { rlMatchGuard: true };

export function MatchMenu({
  config,
  skin = null,
  playing,
  running = playing,
  out = false,
  withLabels = true,
  side = false,
  soloPause,
  round,
  challenge = false,
  device = false,
  together = false,
  onSurrender,
  onLeave,
  onA11yTempo,
  callSeats = [],
  onCallFriend,
  onRematchTogether,
  watching = null,
  onWatch = () => undefined,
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
  // Scenario audit r5 g3 L-4 (spec §25 З429): the browser's «Назад» mid-match took the player out of the game without a
  // word. While they still play, one history entry of the match's own catches it and asks as «Вийти» does; «Вийти»
  // there leaves, «Скасувати» stays (the entry is put back for the next «Назад»). Once they no longer play, the entry
  // becomes the hub's own (Home's «back to Грати» entry), and a later guard takes it again instead of adding one.
  const guard = running && (playing || together);
  useEffect(() => {
    if (!guard) return;
    const state = history.state as { rlMatchGuard?: boolean; rlMatchSpent?: boolean } | null;
    if (state?.rlMatchSpent === true) history.replaceState(MATCH_GUARD, '');
    else if (state?.rlMatchGuard !== true) history.pushState(MATCH_GUARD, '');
    const onPop = (): void => {
      history.pushState(MATCH_GUARD, '');
      setAsk('leave');
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if ((history.state as { rlMatchGuard?: boolean } | null)?.rlMatchGuard === true)
        history.replaceState({ rlHubScreen: true, rlMatchSpent: true }, '');
    };
  }, [guard]);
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
        aria-label={
          watching?.allowed === true
            ? `${t('ui.menu.open')}. ${t('ui.watch.allow')}. ${t('ui.watch.count', { n: watching.count })}`
            : t('ui.menu.open')
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="menu-open"
        onClick={() => setOpen(true)}
      >
        <Icon name="menu" size={22} />
        {/* З930: everyone at the table sees that they may be watched, and by how many. */}
        {watching?.allowed === true && (
          <span className="watch-badge num" data-testid="watch-badge" aria-hidden="true">
            <Icon name="eye" size={12} />
            {watching.count}
          </span>
        )}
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
          <HowToPlay config={config} skin={skin} dialog />
        </div>
        {watching !== null && (watching.mine || watching.allowed) && (
          <div className="rl-set-card">
            <WatchAllow watching={watching} onChange={onWatch} />
          </div>
        )}
        {((callSeats.length > 0 && onCallFriend !== undefined) ||
          onRematchTogether !== undefined) && (
          <Section title={t('ui.call.button')}>
            <div className="match-menu-call" data-testid="menu-call">
              {callSeats.length > 0 && onCallFriend !== undefined ? (
                <>
                  <p className="match-menu-call-note">{t('ui.call.window')}</p>
                  {callSeats.map(({ seat, name }) => (
                    <Button
                      key={seat}
                      data-testid="menu-call-friend"
                      onClick={() => {
                        setOpen(false);
                        onCallFriend(seat);
                      }}
                    >
                      <Icon name="people" />
                      {t('ui.call.seat', { name })}
                    </Button>
                  ))}
                </>
              ) : (
                <>
                  <p className="match-menu-call-note">{t('ui.call.closed')}</p>
                  <Button
                    data-testid="menu-rematch-together"
                    onClick={() => {
                      setOpen(false);
                      onRematchTogether?.();
                    }}
                  >
                    <Icon name="people" />
                    {t('ui.rematchTogether.button')}
                  </Button>
                </>
              )}
            </div>
          </Section>
        )}
        {/* Scenario audit r3 group 3 L-5: moving to another device mid-match, without leaving for the hub's settings.
            Scenario audit r4 group 3 L-3: above the settings, not under them, where it was hard to find. */}
        <div className="rl-set-card rl-set-card--more" data-testid="menu-transfer">
          <TransferSession />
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
          <ShortcutsSetting />
          <ScreenReaderSetting {...(onA11yTempo === undefined ? {} : { onTurnOn: onA11yTempo })} />
        </Section>
        {/* Spec §25 З670: the letter names this match. */}
        <div className="rl-set-card">
          <ReportProblem />
        </div>
        {/* Clarity audit r4 L7 (З430): the note scrolls with the menu; only the buttons stay at its bottom edge. */}
        {running && soloPause === true && playing && !challenge && (
          <p className="match-menu-call-note" data-testid="solo-pause-note">
            {t('ui.match.pauseNote')}
          </p>
        )}
        {running && (
          <div className="match-menu-exit">
            {playing && !challenge && (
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
        description={
          device && ask === 'leave' && (playing || together) ? (
            t('ui.device.leaveInfo')
          ) : challenge ? (
            t('ui.challenge.leaveInfo')
          ) : ask === 'leave' ? (
            out || !playing ? (
              t(out ? 'ui.match.leaveOut' : 'ui.match.leaveInfo')
            ) : (
              // Clarity audit r3 M15 (D444): «Вийти» is for good; a short break is just closing the game.
              <>
                {t('ui.match.leaveInfo')}
                <br />
                {t(soloPause === true ? 'ui.match.pauseNote' : 'ui.match.leaveAway')}
              </>
            )
          ) : (
            t(device ? 'ui.device.surrenderInfo' : surrenderInfoKey(round))
          )
        }
        confirmLabel={ask === 'leave' ? t('ui.match.leave') : t('ui.match.surrender')}
        cancelLabel={t('ui.match.cancel')}
        onConfirm={confirm}
        onCancel={() => setAsk('none')}
        danger={!(ask === 'leave' && (out || device))}
        testId="match-confirm"
      />
    </>
  );
}
