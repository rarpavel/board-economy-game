/**
 * Safety audit r1 H3 (D314): a report says what it is about. «Поскаржитися на нік» stays one tap; «Інша скарга»
 * opens this choice: requests and invites, behaviour in the game, something else. No free text (nothing to moderate
 * in the report itself).
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button } from '../ui/index.ts';

export type ReportReason = 'request' | 'behavior' | 'other';
export const REPORT_REASONS: readonly ReportReason[] = ['request', 'behavior', 'other'];

export function ReportReasons({
  busy,
  onPick,
  onCancel,
  reasons = REPORT_REASONS,
}: {
  busy: boolean;
  onPick: (reason: ReportReason) => void;
  onCancel: () => void;
  /** Out of a match there is no game behaviour to report. */
  reasons?: readonly ReportReason[];
}) {
  const { t } = useI18n();
  return (
    <span
      className="person-menu"
      role="group"
      aria-label={t('ui.report.title')}
      data-testid="report-reasons"
    >
      <span>{t('ui.report.title')}</span>
      {reasons.map((r) => (
        <Button key={r} data-testid={`report-${r}`} aria-disabled={busy} onClick={() => onPick(r)}>
          {t(`ui.report.${r}`)}
        </Button>
      ))}
      <Button onClick={onCancel}>{t('ui.friends.cancel')}</Button>
    </span>
  );
}
