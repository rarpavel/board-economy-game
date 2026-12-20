/**
 * Bottom sheet of the match (issue 92 part b, design system BottomSheet, Z12): collapsed it is one 44 pt row with the
 * place by capital («Місце 2 · −180», D5); open it holds property management and the settings. Open by default when
 * the screen is at least 700 px high (design: the sheet shows its content there), collapsed on shorter phones so the
 * board keeps the room. Own debt opens it, since the debt card lives inside; the fair's discount opens it once.
 * Two tabs (UX v2 §8 row 11): «Моє майно» with the panels, «Журнал» with every event as text, newest first (spec §14).
 */
import { onHintAction } from './hintAction.ts';
import { useEffect, useState, type ReactNode } from 'react';
import type { Config, State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Sheet } from '../ui/index.ts';
import { activeDebt } from './manage.ts';
import { capitalOf } from './results.ts';
import type { JournalLine } from '../plan/PlanLayer.tsx';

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

export function MatchSheet({
  state,
  config,
  me,
  journal = [],
  children,
}: {
  state: State | null;
  config: Config | null;
  me: number | null;
  /** The match journal, newest first. */
  journal?: readonly JournalLine[];
  children: ReactNode;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(() => window.innerHeight >= SHEET_OPEN_FROM);
  const [tab, setTab] = useState<'property' | 'journal'>('property');
  // The fair's discount (E05) is a card inside: the sheet opens once when it arrives, and can be closed again.
  const fair =
    state !== null && me !== null
      ? state.seats.find((s) => s.seat === me)?.fairDiscountThisTurn === true
      : false;
  useEffect(() => {
    if (fair) {
      setOpen(true);
      setTab('property');
    }
  }, [fair]);
  // #96: a hint button for the basket or «Моє майно» opens the sheet that holds them.
  useEffect(
    () =>
      onHintAction((a) => {
        if (a.kind === 'trade') return;
        setOpen(true);
        setTab('property');
      }),
    [],
  );
  // Own debt is a decision card (Z1, D130): the sheet that holds it never stays collapsed over it.
  const mustOpen = state !== null && me !== null && activeDebt(state)?.debtor === me;
  const at = state !== null && config !== null && me !== null ? placeOf(state, config, me) : null;
  const summary =
    at === null
      ? t('ui.sheet.toggle')
      : at.place === 1
        ? t('ui.sheet.leader')
        : t('ui.sheet.place', { place: String(at.place), amount: formatAmount(locale, at.gap) });
  return (
    <div className="match-sheet" data-testid="match-sheet">
      <Sheet
        open={open || mustOpen}
        onToggle={() => setOpen((o) => !o)}
        summary={summary}
        handleLabel={t('ui.sheet.toggle')}
        tabs={[
          { id: 'property', label: t('ui.property.open') },
          { id: 'journal', label: t('ui.plan.journal') },
        ]}
        // Own debt is a card of «Моє майно»: that tab is shown while it is open.
        tab={mustOpen ? 'property' : tab}
        // While the own debt holds the sheet on «Моє майно», the journal tab waits.
        onTab={(id) => {
          if (!mustOpen) setTab(id === 'journal' ? 'journal' : 'property');
        }}
      >
        {/* Kept mounted when hidden: the panels hold their own state (basket, open cards). */}
        <div hidden={tab === 'journal' && !mustOpen}>{children}</div>
        {tab === 'journal' && !mustOpen && (
          <ol className="match-journal" data-testid="journal">
            {journal.length === 0 ? (
              <li>{t('ui.plan.journalEmpty')}</li>
            ) : (
              journal.map((line) => <li key={line.id}>{line.text}</li>)
            )}
          </ol>
        )}
      </Sheet>
    </div>
  );
}
