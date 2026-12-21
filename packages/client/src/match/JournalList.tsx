/**
 * The match journal list (spec §14), in the sheet's «Журнал» tab and the desktop column. Round-2 audit (u1 M9): a line
 * about a seat starts with that seat's flag in its colour (the same flag as the pawn and the avatar), the own lines are
 * bold, and «Раунд N» is a divider between rounds, so the list is not one run of same-size text.
 */
import { playerOfSeat } from '../board/model.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { JournalLine } from '../plan/PlanLayer.tsx';
import { FlagIcon } from '../ui/index.ts';

export function JournalList({
  journal,
  you,
}: {
  journal: readonly JournalLine[];
  you: number | null;
}) {
  const { t } = useI18n();
  return (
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
                  <FlagIcon player={playerOfSeat(seat)} size={12} />
                </span>
              )}
              {line.text}
            </li>
          );
        })
      )}
    </ol>
  );
}
