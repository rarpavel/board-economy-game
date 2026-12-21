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
  readonly onBuild: () => void;
  /** Trades are closed (the last round) or the match is not playing: the slot is greyed (aria-disabled). */
  readonly tradeClosed: boolean;
  /** Reactions can be sent now (issue 101); no slot otherwise. */
  readonly reactions: boolean;
  /** «Обмін» was tapped: its draft opens in the card slot, so an open sheet steps aside (round 2, u2 M4). */
  readonly onTrade?: () => void;
  /** The reactions picker is open (round 2 H2): the slot shows it pressed. */
  readonly reactionsOpen?: boolean;
}

export function MatchDock({
  sheet,
  onSheet,
  onBuild,
  tradeClosed,
  reactions,
  onTrade,
  reactionsOpen = false,
}: MatchDockProps) {
  const { t } = useI18n();
  return (
    <>
      <DockSlot
        icon={<Icon name="home" />}
        label={t('ui.dock.property')}
        pressed={sheet === 'property'}
        onClick={() => onSheet('property')}
        testId="dock-property"
      />
      <DockSlot
        icon={<Icon name="build" />}
        label={t('ui.build.open')}
        onClick={onBuild}
        testId="dock-build"
      />
      <DockSlot
        icon={<Icon name="trade" />}
        label={t('ui.trade.open')}
        unavailable={tradeClosed}
        onClick={() => {
          if (pressKey(document, 'trade')) onTrade?.();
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
