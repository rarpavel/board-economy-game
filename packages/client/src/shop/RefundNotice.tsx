/**
 * «Гроші за «…» повернуто» with «Зрозуміло» (scenario audit g6 H2-H1): one line for each refunded purchase this device has not
 * acknowledged. «Скіни» and the hub (З1040) show the same line; an answer in one place counts in both.
 */
import { useState } from 'react';
import { deviceStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Banner, Button } from '../ui/index.ts';
import { itemName } from './itemName.ts';
import { boughtItem } from './skinRows.ts';

export const REFUND_SEEN_KEY = 'rl.refundSeen';

/** Refunds the player already acknowledged on this device. */
const seenRefunds = (): string[] => {
  try {
    const v: unknown = JSON.parse(deviceStorage().getItem(REFUND_SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export function RefundNotice({
  refunded,
  testId,
}: {
  /** Item ids as the server lists them. */
  readonly refunded: readonly string[];
  readonly testId: string;
}) {
  const { t, locale } = useI18n();
  const [, setAnswered] = useState(0);
  const seen = seenRefunds();
  return refunded
    .filter((id) => !seen.includes(id))
    .map((id) => {
      const item = boughtItem(id);
      return (
        <Banner key={id} tone="warn" testId={testId} className="refund-notice">
          <span>
            {t('ui.skins.refunded', { name: item === undefined ? id : itemName(t, locale, item) })}
          </span>
          <Button
            variant="text"
            data-testid={`${testId}-ok`}
            onClick={() => {
              deviceStorage().setItem(REFUND_SEEN_KEY, JSON.stringify([...seenRefunds(), id]));
              setAnswered((n) => n + 1);
            }}
          >
            {t('ui.shop.slowOk')}
          </Button>
        </Banner>
      );
    });
}
