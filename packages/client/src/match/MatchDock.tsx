/**
 * Slot row of the match dock (UI redesign M1, plan decisions 2–3): «Майно», «Будувати», «Обмін», «Журнал»,
 * «Реакції» under the hero button. The panels behind them keep their own logic and guards: «Обмін» and «Реакції» press
 * the panel's own button found by `data-key`, as the keyboard does (plan/matchKeys.ts); with no such button (an offer
 * already sent, a draft open, the reactions resting) the tap does nothing, as the key does. Their own states and
 * reasons move onto the slots with the trade (S4) and reactions screens.
 */
import { Icon } from '../ui/icon/index.ts';
import { DockSlot } from '../ui/hud/index.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { SheetTabId } from './MatchSheet.tsx';

/** Presses the enabled panel button with this `data-key`; false when there is none to press. */
export function pressKey(doc: Document, key: string): boolean {
  const el = doc.querySelector(`[data-key="${key}"]`);
  if (!(el instanceof HTMLElement) || el.getAttribute('aria-disabled') === 'true') return false;
  if ((el as HTMLButtonElement).disabled) return false;
  el.click();
  return true;
}

export interface MatchDockProps {
  /** The sheet tab that is open, or null. */
  readonly sheet: SheetTabId | null;
  readonly onSheet: (tab: SheetTabId) => void;
  /** Backlog A13 (З467): the sheet was opened with «Будувати», so that slot is lit instead of «Майно». */
  readonly building?: boolean;
  readonly onBuild: () => void;
  /** No full group to build on (round 2 u2 M5): the slot is grey; a tap still says why. */
  readonly buildUnavailable?: boolean;
  /** Trades are closed (the last round) or the match is not playing: the slot is greyed (aria-disabled). */
  readonly tradeClosed: boolean;
  /** Reactions can be sent now (issue 101); no slot otherwise. */
  readonly reactions: boolean;
  /** The reactions picker is open (round 2 H2): the slot shows it pressed. */
  readonly reactionsOpen?: boolean;
  /** UI re-audit r7 H1: «Обмін» was tapped (own debt then steps aside for the draft). */
  readonly onTrade?: () => void;
}

export function MatchDock({
  sheet,
  onSheet,
  building = false,
  onBuild,
  buildUnavailable = false,
  tradeClosed,
  reactions,
  reactionsOpen = false,
  onTrade,
}: MatchDockProps) {
  const { t } = useI18n();
  return (
    <>
      <DockSlot
        icon={<Icon name="home" />}
        label={t('ui.dock.property')}
        pressed={sheet === 'property' && !building}
        onClick={() => onSheet('property')}
        testId="dock-property"
      />
      <DockSlot
        icon={<Icon name="build" />}
        label={t('ui.build.open')}
        unavailable={buildUnavailable}
        pressed={sheet === 'property' && building}
        onClick={onBuild}
        testId="dock-build"
      />
      <DockSlot
        icon={<Icon name="trade" />}
        label={t('ui.trade.open')}
        unavailable={tradeClosed}
        onClick={() => {
          onTrade?.();
          void pressKey(document, 'trade');
        }}
        testId="dock-trade"
      />
      <DockSlot
        icon={<Icon name="log" />}
        label={t('ui.plan.journal')}
        pressed={sheet === 'journal'}
        onClick={() => onSheet('journal')}
        testId="dock-journal"
      />
      <DockSlot
        icon={<Icon name="chat" />}
        label={t('ui.react.open')}
        unavailable={!reactions}
        pressed={reactionsOpen}
        onClick={() => void pressKey(document, 'reactions')}
        testId="dock-reactions"
      />
    </>
  );
}
