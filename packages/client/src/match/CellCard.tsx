/**
 * Card of the cell picked on the board (artboard M15, UX v2 §2): its number, name, what it is, whose it is and its
 * rents. It reads like the cell's line in «План»: the same template of texts-v1 §7 with the name taken out into the
 * title, so the board and the screen reader say one thing. It only informs; a tap on the cell again, on the water or
 * Esc puts it away. In the phone's card slot (island plan I-G3) its close button does too; the rest of the card lets
 * taps through to the board under it, so a double tap or a drag on a cell it covers still reaches the island.
 */
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { CELL_A11Y_EN, CELL_A11Y_UK, cellA11yLabel } from '../plan/cellLabel.ts';
import { cellInputs } from '../plan/planModel.ts';
import { DecisionCard } from '../ui/index.ts';
import { CloseButton } from '../ui/overlay/index.ts';
import { buyCardModel } from './buyCard.ts';

export function CellCard({
  state,
  config,
  cell,
  skin,
  you,
  atTop,
  onClose,
}: {
  state: State;
  config: Config;
  cell: number;
  skin: SkinManifest | null;
  you: number | null;
  /** Over the top edge of the board (the cell is in its lower half), else over the bottom edge. */
  atTop: boolean;
  /** In the card slot over the dock (phone frame, I-G3): a close button puts it away. */
  onClose?: () => void;
}) {
  const { t, locale } = useI18n();
  const n = (v: number): string => formatAmount(locale, v);
  const input = cellInputs(state, config, you, { t, locale, skin })[cell];
  if (input === undefined) return null;
  const strings = { ...(locale === 'en' ? CELL_A11Y_EN : CELL_A11Y_UK), formatAmount: n };
  // «група Слобожанщина, вільно; тут: ти»: the template without the number and the name, which the title carries.
  const meta = cellA11yLabel({ ...input, name: '' }, strings).replace(/^\d+\.\s*/, '');
  const model = buyCardModel(config, cell, skin, locale);
  const number = t('ui.buy.number', { n: String(cell) });
  const labels =
    model === null
      ? []
      : model.group === null
        ? model.rents.map((_, i) =>
            t('ui.buy.infraCount', { n: String(i + 1), total: String(model.rents.length) }),
          )
        : [
            t('ui.buy.base'),
            ...(model.stageNames ?? model.rents.slice(1).map((_, i) => String(i + 1))),
          ];
  return (
    <div
      className={
        onClose === undefined ? `cell-card ${atTop ? 'at-top' : 'at-bottom'}` : 'cell-card in-slot'
      }
    >
      {onClose !== undefined && <CloseButton label={t('ui.common.close')} onClick={onClose} />}
      <DecisionCard
        testId="cell-card"
        label={input.name}
        title={input.name}
        group={
          model === null ? 'infra' : model.group === null ? 'infra' : model.group.toLowerCase()
        }
        groupLabel={
          model === null || model.groupName === null ? number : `${model.groupName} · ${number}`
        }
        meta={<span className="cell-meta">{meta}</span>}
      >
        {model !== null && (
          <dl className="rents" aria-label={t('ui.buy.rents')}>
            {model.rents.map((r, i) => (
              <div key={i}>
                <dt>{labels[i]}</dt>
                <dd className="num">{n(r)}</dd>
              </div>
            ))}
          </dl>
        )}
      </DecisionCard>
    </div>
  );
}
