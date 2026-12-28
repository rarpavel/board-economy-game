/**
 * The match journal list (spec §14), in the sheet's «Журнал» tab and the desktop column. Round-2 audit (u1 M9): a line
 * about a seat starts with that seat's flag in its colour (the same flag as the pawn and the avatar), the own lines are
 * bold, and «Раунд N» is a divider between rounds, so the list is not one run of same-size text.
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { JournalLine } from '../plan/PlanLayer.tsx';
import { FlagIcon } from '../ui/index.ts';
import { useSeatColour } from './seatColours.ts';

export function JournalList({
  journal,
  you,
  orderNote = false,
}: {
  journal: readonly JournalLine[];
  you: number | null;
  /** Clarity audit r3 M8: «Нове зверху» over the list (the phone sheet; the desktop column keeps its header). */
  orderNote?: boolean;
}) {
  const { t } = useI18n();
  const colour = useSeatColour();
  return (
    <>
      {/* Clarity audit r3 M8: readers read the list top down; it says the newest line is on top. */}
      {orderNote && journal.length > 1 && (
        <p className="journal-order hint">{t('ui.log.newestFirst')}</p>
      )}
      <ol className="match-journal" data-testid="journal">
        {journal.length === 0 ? (
          <li>{t('ui.plan.journalEmpty')}</li>
        ) : (
          journal.map((line) => {
            const seat = line.seat ?? null;
            const kind =
              line.round === true ? 'round' : seat !== null && seat === you ? 'mine' : undefined;
            return (
              <li key={line.id} data-kind={kind} data-seat={seat ?? undefined}>
                {seat !== null && (
                  <span className="journal-flag">
                    <FlagIcon player={colour(seat)} size={12} />
                  </span>
                )}
                {line.text}
              </li>
            );
          })
        )}
      </ol>
    </>
  );
}
