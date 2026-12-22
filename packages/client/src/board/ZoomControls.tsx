/**
 * Issue 103 decision 4 (desktop): «+», «−» and «Центрувати» at the board's bottom right, with accessible names, as the
 * alternative to a pinch (UX v2 §2 «Фокус і введення»). The wheel over the board zooms the same way (D173). Next to
 * them the labels' density (plan I-L2).
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Icon } from '../ui/icon/index.ts';
import { LabelDensity } from './LabelDensity.tsx';

/** One wheel notch or button press. */
export const ZOOM_STEP = 1.25;

/**
 * Re-audit r3 u5 M5: the «+» and «−» of both camera rows (desktop here, the phone frame's ZoomButtons): icons, the
 * same step, names and `data-key`s, so the two rows cannot drift apart.
 */
export function ZoomSteps({ onZoom }: { readonly onZoom: (factor: number) => void }) {
  const { t } = useI18n();
  return (
    <>
      <button
        type="button"
        data-key="zoomIn"
        aria-label={t('ui.zoom.in')}
        onClick={() => onZoom(ZOOM_STEP)}
      >
        <Icon name="plus" size={22} />
      </button>
      <button
        type="button"
        data-key="zoomOut"
        aria-label={t('ui.zoom.out')}
        onClick={() => onZoom(1 / ZOOM_STEP)}
      >
        <Icon name="minus" size={22} />
      </button>
    </>
  );
}

export function ZoomControls({
  onZoom,
  onCentre,
}: {
  onZoom: (factor: number) => void;
  onCentre: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="zoom-controls" data-testid="zoom-controls">
      <ZoomSteps onZoom={onZoom} />
      {/* Re-audit r3 i2 M3: a narrow board column (1024 px) shows the globe alone, so the row stays one row. */}
      <button type="button" aria-label={t('ui.zoom.centre')} onClick={onCentre}>
        <Icon name="globe" size={22} className="zoom-centre-icon" />
        <span className="zoom-centre-text">{t('ui.zoom.centre')}</span>
      </button>
      <LabelDensity />
    </div>
  );
}
