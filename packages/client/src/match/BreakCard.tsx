/** Spec 121 decision 7: the results card «Ти граєш уже 1,5 години. Час на перерву?» with «Зрозуміло». */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { ContextButton, DecisionCard } from '../ui/index.ts';

export function BreakCard({ onOk }: { readonly onOk: () => void }) {
  const { t } = useI18n();
  return (
    <DecisionCard testId="break-card" title={t('ui.break.text')}>
      <div className="card-actions">
        <ContextButton onClick={onOk} data-testid="break-ok">
          {t('ui.break.ok')}
        </ContextButton>
      </div>
    </DecisionCard>
  );
}
