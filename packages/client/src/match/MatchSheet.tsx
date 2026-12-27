/**
 * Bottom sheet of the match (issue 92 part b, design system BottomSheet, Z12): collapsed it is one 44 pt row with the
 * place by capital («Місце 2 · −180», D5); open it holds property management and the settings. Open by default when
 * the screen is at least 700 px high (design: the sheet shows its content there), collapsed on shorter phones so the
 * board keeps the room. Own debt opens it, since the debt card lives inside; the fair's discount opens it once.
 * Two tabs (UX v2 §8 row 11): «Моє майно» with the panels, «Журнал» with every event as text, newest first (spec §14).
 */
import { onHintAction } from './hintAction.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Config, State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button, InlineSheet } from '../ui/index.ts';
import { CloseButton } from '../ui/overlay/index.ts';
import { hasModal } from '../ui/overlay/layers.ts';
import { activeDebt, canBuildNow } from './manage.ts';
import { capitalOf } from './results.ts';
import type { JournalLine } from '../plan/PlanLayer.tsx';
import { JournalList } from './JournalList.tsx';

/** Height from which the sheet starts open. */
export const SHEET_OPEN_FROM = 700;

/** Place of `me` by capital among the seats still playing, and the gap to the leader. */
export function placeOf(state: State, config: Config, me: number): { place: number; gap: number } {
  const totals = state.seats
    .filter((s) => s.status === 'active')
    .map((s) => ({ seat: s.seat, total: capitalOf(state, config, s.seat).total }))
    .sort((a, b) => b.total - a.total);
  const mine = totals.findIndex((x) => x.seat === me);
  const lead = totals[0]?.total ?? 0;
  const own = totals[mine]?.total ?? 0;
  return { place: mine < 0 ? totals.length + 1 : mine + 1, gap: Math.max(0, lead - own) };
}

export type SheetTabId = 'property' | 'journal';

/**
 * UI redesign M1: on a phone held upright the dock opens the sheet (slots «Майно» and «Журнал») and it lies over the
 * board above the dock, closed at first; its summary row gives way to a ✕.
 */
export interface SheetControl {
  readonly open: boolean;
  readonly tab: SheetTabId;
  readonly onOpen: (tab: SheetTabId) => void;
  readonly onClose: () => void;
}

export function MatchSheet({
  state,
  config,
  me,
  journal = [],
  control,
  debtAside,
  children,
}: {
  state: State | null;
  config: Config | null;
  me: number | null;
  /** The match journal, newest first. */
  journal?: readonly JournalLine[];
  /** Open state and tab held by the page (the match frame's dock); the sheet keeps its own without it. */
  control?: SheetControl | undefined;
  /**
   * UI re-audit r7 H1: own debt steps aside for a trade (a draft or an incoming offer, edge-cases 12, 45): the sheet
   * keeps one row (what is short and the timer) and «До боргу», which brings the debt card back.
   */
  debtAside?: { readonly onBack: () => void } | undefined;
  children: ReactNode;
}) {
  const { t, locale } = useI18n();
  const [ownOpen, setOwnOpen] = useState(() => window.innerHeight >= SHEET_OPEN_FROM);
  const [ownTab, setOwnTab] = useState<SheetTabId>('property');
  const open = control?.open ?? ownOpen;
  const tab = control?.tab ?? ownTab;
  const show = (to: SheetTabId): void => {
    if (control !== undefined) control.onOpen(to);
    else {
      setOwnOpen(true);
      setOwnTab(to);
    }
  };
  const showRef = useRef(show);
  showRef.current = show;
  const box = useRef<HTMLDivElement | null>(null);
  const controlRef = useRef(control);
  controlRef.current = control;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  // The fair's discount (E05) is a card inside: the sheet opens once when it arrives, and can be closed again.
  // Re-audit r3 UI 3 M2: only when something can be built; without a full group there is nothing to open it for.
  const mine = state?.seats.find((s) => s.seat === me);
  const fair =
    state !== null && config !== null && mine !== undefined
      ? mine.fairDiscountThisTurn && canBuildNow(state, config, mine.seat)
      : false;
  useEffect(() => {
    if (fair) showRef.current('property');
  }, [fair]);
  // #96: a hint button for the basket or «Моє майно» opens the sheet that holds them.
  useEffect(
    () =>
      onHintAction((a) => {
        if (a.kind === 'trade') return;
        showRef.current('property');
      }),
    [],
  );
  // Own debt is a decision card (Z1, D130): the sheet that holds it never stays collapsed over it.
  const debtNow = state !== null && me !== null && activeDebt(state)?.debtor === me;
  const aside = debtNow && debtAside !== undefined;
  const mustOpen = debtNow && !aside;
  const shown = control !== undefined && open && !mustOpen;
  // Re-audit r3 u2 M4: like the other layers of the match, Esc puts the sheet away (not over a dialog, not one that a
  // layer above already took). Only with focus in the sheet or on the dock's slot that opened it: elsewhere Esc stays
  // the board's (put a cell away, skip the walk). Focus goes back to that slot.
  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || hasModal()) return;
      // The lit slot opened it: «Будувати» opens the same tab as «Майно» (З467).
      const slot =
        document.querySelector<HTMLElement>('[data-testid^="dock-"][aria-pressed="true"]') ??
        document.querySelector<HTMLElement>(`[data-testid="dock-${tab}"]`);
      const from = document.activeElement;
      const inside = box.current?.contains(from) === true;
      if (!inside && (slot === null || from !== slot)) return;
      if (from instanceof HTMLElement && from.matches('input, select, textarea')) return;
      e.preventDefault();
      if (inside) slot?.focus();
      controlRef.current?.onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown, tab]);
  // The dock opened it: focus goes to its open tab, so a screen reader lands in the sheet and Tab moves on inside it.
  useEffect(() => {
    if (!shown) return;
    const from = document.activeElement;
    // Not from `body`: the sheet also comes back when one's own debt ends, which nobody asked to focus.
    const fromDock = from instanceof HTMLElement && from.closest('[data-testid^="dock-"]') !== null;
    if (!fromDock) return;
    box.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    // Only on opening: a tab switch keeps focus where the tab list put it.
  }, [shown]);
  // u3 L5: on a short phone the open sheet covers the island; one's own roll puts it away so the token's walk shows.
  const turn = state?.turn ?? null;
  const ownRoll =
    turn !== null && turn.seat === me && turn.rollsThisTurn > 0
      ? `${turn.turnId}:${turn.rollsThisTurn}`
      : null;
  const lastRoll = useRef(ownRoll);
  useEffect(() => {
    if (ownRoll === lastRoll.current) return;
    lastRoll.current = ownRoll;
    if (ownRoll === null || window.innerHeight >= SHEET_OPEN_FROM) return;
    // Focus in the sheet would fall to the page when it hides: it goes to the dock's slot instead.
    if (box.current?.contains(document.activeElement) === true) {
      document.querySelector<HTMLElement>(`[data-testid="dock-${tabRef.current}"]`)?.focus();
    }
    controlRef.current?.onClose();
  }, [ownRoll]);
  const at = state !== null && config !== null && me !== null ? placeOf(state, config, me) : null;
  const summary =
    at === null
      ? t('ui.sheet.toggle')
      : at.place === 1
        ? t('ui.sheet.leader')
        : t('ui.sheet.place', { place: String(at.place), amount: formatAmount(locale, at.gap) });
  return (
    <div
      ref={box}
      className={control === undefined ? 'match-sheet' : 'match-sheet framed'}
      data-testid="match-sheet"
      // Non-modal on purpose (the board, «Кинути» and the dock stay live under it): a named region, not a dialog.
      role="region"
      aria-label={t('ui.sheet.toggle')}
      data-must-open={mustOpen ? '' : undefined}
      data-debt-aside={aside ? '' : undefined}
      hidden={control !== undefined && !open && !mustOpen && !aside}
    >
      {aside && (
        <Button
          variant="secondary"
          className="debt-back"
          data-testid="debt-back"
          onClick={() => {
            debtAside.onBack();
            // The button goes with the row: focus moves to the debt card's sum, not to the page.
            requestAnimationFrame(() =>
              box.current
                ?.querySelector<HTMLElement>(
                  '[data-testid="debt"] .rib [tabindex="-1"], [role="tab"][aria-selected="true"]',
                )
                ?.focus(),
            );
          }}
        >
          {t('ui.debt.back')}
        </Button>
      )}
      {/* Own debt holds the sheet open: no ✕ while it does. */}
      {control !== undefined && !mustOpen && !aside && (
        <CloseButton label={t('ui.common.close')} onClick={control.onClose} />
      )}
      <InlineSheet
        open={open || mustOpen || aside}
        onToggle={() => (control === undefined ? setOwnOpen((o) => !o) : control.onClose())}
        summary={summary}
        handleLabel={t('ui.sheet.toggle')}
        tabs={[
          { id: 'property', label: t('ui.property.open') },
          { id: 'journal', label: t('ui.plan.journal') },
        ]}
        // Own debt is a card of «Моє майно»: that tab is shown while it is open.
        tab={mustOpen || aside ? 'property' : tab}
        // While the own debt holds the sheet on «Моє майно», the journal tab waits.
        onTab={(id) => {
          if (!mustOpen) show(id === 'journal' ? 'journal' : 'property');
        }}
      >
        {/* Kept mounted when hidden: the panels hold their own state (basket, open cards). */}
        <div hidden={tab === 'journal' && !mustOpen && !aside}>{children}</div>
        {tab === 'journal' && !mustOpen && !aside && (
          <JournalList journal={journal} you={me} orderNote />
        )}
      </InlineSheet>
    </div>
  );
}
