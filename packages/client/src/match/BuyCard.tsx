/**
 * Buy card (#92 part c, mockup M04s): a decision card over the bottom of the board (Z1) with the cell's group, number,
 * name, price and rents, and the turn's buttons below. Numbers come from the rules config, names from the skin pack.
 */
import type { ReactNode } from 'react';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { DecisionCard } from '../ui/index.ts';
import type { BuyCardModel } from './buyCard.ts';
import { cellName } from './CardPanel.tsx';

export function BuyCard({
  model,
  note,
  children,
}: {
  model: BuyCardModel;
  /** A line above the buttons: the on-card hint L01 (#96). */
  note?: ReactNode;
  children?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const n = (v: number): string => formatAmount(locale, v);
  const title = model.name ?? cellName(t, model.cell);
  const labels =
    model.group === null
      ? model.rents.map((_, i) =>
          t('ui.buy.infraCount', { n: String(i + 1), total: String(model.rents.length) }),
        )
      : [
          t('ui.buy.base'),
          ...(model.stageNames ?? model.rents.slice(1).map((_, i) => String(i + 1))),
        ];
  return (
    <DecisionCard
      testId="buy-card"
      label={title}
      title={title}
      group={model.group === null ? 'infra' : model.group.toLowerCase()}
      groupLabel={
        model.groupName === null
          ? t('ui.buy.number', { n: String(model.cell) })
          : `${model.groupName} · ${t('ui.buy.number', { n: String(model.cell) })}`
      }
      meta={
        model.levelPrice === null
          ? t('ui.buy.freeInfra', { price: n(model.price) })
          : t('ui.buy.free', { price: n(model.price), level: n(model.levelPrice) })
      }
    >
      <dl className="rents" aria-label={t('ui.buy.rents')}>
        {model.rents.map((r, i) => (
          <div key={i}>
            <dt>{labels[i]}</dt>
            <dd className="num">{n(r)}</dd>
          </div>
        ))}
      </dl>
      {note}
      <div className="card-actions">{children}</div>
    </DecisionCard>
  );
}
