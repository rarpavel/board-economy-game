/** Spec 121 decision 7: the results card «Ти граєш уже 1,5 години. Час на перерву?» with «Зрозуміло». */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { ContextButton } from '../ui/index.ts';
import { DecisionCard } from '../ui/hud/index.ts';
import { Icon } from '../ui/icon/index.ts';

export function BreakCard({ onOk }: { readonly onOk: () => void }) {
  const { t } = useI18n();
  return (
    <DecisionCard
      className="rl-card"
      testId="break-card"
      tone="honey"
      icon={<Icon name="clock" />}
      label={t('ui.break.text')}
      title={t('ui.break.text')}
    >
      <div className="card-actions">
        <ContextButton onClick={onOk} data-testid="break-ok">
          {t('ui.break.ok')}
        </ContextButton>
      </div>
    </DecisionCard>
  );
}
