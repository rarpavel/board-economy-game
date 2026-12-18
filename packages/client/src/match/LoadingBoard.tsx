/**
 * Loading screen of the match (C23, #92 decision 4): the brand mark and a progress line in the board's place until
 * the board's first frame. It sits in the page flow, not over it, so nothing is blocked if the board is slow.
 */
import { useI18n } from '../i18n/I18nProvider.tsx';

/** The game's name is the brand mark (no logo asset yet); it is not translated. */
const BRAND = 'Rollisle';

export function LoadingBoard() {
  const { t } = useI18n();
  return (
    <div className="loading-board" role="status" data-testid="loading-board">
      <span className="wordmark" aria-hidden="true">
        {BRAND}
      </span>
      <span className="loading-bar" aria-hidden="true" />
      <span>{t('ui.loading.board')}</span>
    </div>
  );
}
