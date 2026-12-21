/**
 * UI redesign M2: the phone frame's «+» and «−» under the HUD band's right end, the alternative to a pinch (WCAG 2.5.7),
 * with the same step and `data-key`s as the desktop camera buttons (board/ZoomControls.tsx). The labels' density
 * sits in the HUD menu there. Round 2 plan H15 (spec D28): while the island is zoomed in, «Центрувати» under them
 * brings the whole board back and gives the camera back to the board.
 */
import { ZOOM_STEP } from '../board/ZoomControls.tsx';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Icon } from '../ui/icon/index.ts';

export function ZoomButtons({
  onZoom,
  onCentre,
  zoomed,
}: {
  readonly onZoom: (factor: number) => void;
  readonly onCentre: () => void;
  readonly zoomed: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="zoom-buttons" data-testid="zoom-buttons">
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
      {zoomed && (
        <button
          type="button"
          data-testid="zoom-centre"
          aria-label={t('ui.zoom.centre')}
          title={t('ui.zoom.centre')}
          onClick={onCentre}
        >
          <Icon name="globe" size={22} />
        </button>
      )}
    </div>
  );
}
