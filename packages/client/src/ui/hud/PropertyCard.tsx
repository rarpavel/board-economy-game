/**
 * Property card (redesign line E): a decision card in the group colour with the price under a coin, a status note and the
 * rent per level as tiles, the current level in honey. Used by purchase (S3) and the «Моє майно» sheet (S5). Labels and
 * amounts come from the caller (engine values, texts-v1 stage names).
 */
import type { CSSProperties } from 'react';
import { DecisionCard, type DecisionCardProps } from './DecisionCard.tsx';
import { Money } from './Money.tsx';
import { useI18n } from '../../i18n/I18nProvider.tsx';
import { formatAmount } from '../../i18n/i18n.ts';

export interface RentTile {
  /** Level name, e.g. «Рента», «Оновлення», «Розквіт», «Перлина». */
  readonly label: string;
  readonly amount: number;
}

export interface RentTilesProps {
  readonly tiles: readonly RentTile[];
  /** Index of the level in force; none when null. */
  readonly current?: number | null;
  /** Accessible name of the list, e.g. «Рента за рівнями». */
  readonly label: string;
}

export function RentTiles({ tiles, current = null, label }: RentTilesProps) {
  const { locale } = useI18n();
  return (
    <ul
      className="rl2-tiles"
      aria-label={label}
      style={{ '--cols': String(Math.max(1, tiles.length)) } as CSSProperties}
    >
      {tiles.map((tile, i) => (
        <li key={i} aria-current={i === current ? 'true' : undefined}>
          <small>{tile.label}</small>
          {formatAmount(locale, tile.amount)}
        </li>
      ))}
    </ul>
  );
}

export interface PropertyCardProps extends Omit<DecisionCardProps, 'children' | 'tone'> {
  readonly group: string;
  /** Price (or nominal) under the coin. */
  readonly price: number;
  /** Status next to the price, e.g. «Вільний · рівень 100». */
  readonly priceNote?: string | undefined;
  readonly rents: readonly RentTile[];
  readonly currentRent?: number | null;
  readonly rentsLabel: string;
}

export function PropertyCard({
  price,
  priceNote,
  rents,
  currentRent = null,
  rentsLabel,
  ...card
}: PropertyCardProps) {
  return (
    <DecisionCard {...card}>
      <div className="rl2-prop-price">
        <Money amount={price} size="xl" />
        {priceNote !== undefined && <span className="note">{priceNote}</span>}
      </div>
      <RentTiles tiles={rents} current={currentRent} label={rentsLabel} />
    </DecisionCard>
  );
}
