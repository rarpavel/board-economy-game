/**
 * Re-audit r3 u4 M4: «Продати рівень» loses half the level's price and a lap of rent, so outside one's own debt the
 * first tap only arms it: the button asks «Так, продати» and the line beside it says what the rent becomes. A second
 * tap within a few seconds sells; otherwise it disarms by itself. The cell card asks the same way.
 */
import { useId } from 'react';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';

export function SellLevel({
  cell,
  sell,
  off,
  ask,
  armed,
  confirm,
  rent,
  onSell,
}: {
  cell: number;
  sell: number;
  off: boolean;
  /** False in one's own debt: the tap sells at once. */
  ask: boolean;
  armed: boolean;
  confirm: (cell: number) => boolean;
  rent: { readonly from: number; readonly to: number };
  onSell: () => void;
}) {
  const { t, locale } = useI18n();
  const amount = (n: number): string => formatAmount(locale, n);
  const live = ask && armed;
  const rentId = useId();
  return (
    <>
      <button
        type="button"
        className={live ? 'sell-armed' : undefined}
        data-testid="sell-level"
        data-armed={live ? '' : undefined}
        aria-disabled={off}
        aria-describedby={live ? rentId : undefined}
        onClick={() => {
          if (off) return;
          if (!ask || confirm(cell)) onSell();
        }}
      >
        {live
          ? t('ui.property.sellConfirm', { amount: amount(sell) })
          : t('ui.property.sell', { amount: amount(sell) })}
      </button>
      {/* Always there and polite, so the armed state is announced: a name change of a focused button often is not. */}
      <span id={rentId} className="hint sell-rent" aria-live="polite">
        {live ? t('ui.property.sellRent', { from: amount(rent.from), to: amount(rent.to) }) : ''}
      </span>
    </>
  );
}
