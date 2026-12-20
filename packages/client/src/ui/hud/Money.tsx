/**
 * Money with the coin (redesign line E, plan «Капсула гравця» and H3): the amount is formatted for the locale, a signed
 * amount keeps its sign next to the colour (never colour alone).
 */
import { formatAmount } from '../../i18n/i18n.ts';
import { useI18n } from '../../i18n/I18nProvider.tsx';

export type MoneySize = 'sm' | 'md' | 'lg' | 'xl';

export interface MoneyProps {
  /** Integer amount (engine money). */
  readonly amount: number;
  /** Delta mode: «+120» in success, «−80» in danger. */
  readonly signed?: boolean;
  readonly size?: MoneySize;
  /** Screen reader text when the bare number is not enough, e.g. «Готівка 1 800». */
  readonly label?: string;
  readonly testId?: string;
}

/** Decorative coin; the amount next to it carries the meaning. */
export function Coin() {
  return <i className="rl2-coin" aria-hidden="true" />;
}

export function Money({ amount, signed = false, size = 'md', label, testId }: MoneyProps) {
  const { locale } = useI18n();
  const tone = !signed || amount === 0 ? '' : amount > 0 ? ' plus' : ' minus';
  return (
    <span
      className={`rl2-money ${size}${tone}`}
      aria-label={label}
      role={label === undefined ? undefined : 'img'}
      data-testid={testId}
    >
      <Coin />
      {formatAmount(locale, amount, signed)}
    </span>
  );
}
