/**
 * On-card ledger hints (#96 decision 2, D61): L01, L02 and L09 sit on their decision card (buy, auction, own debt)
 * at its first appearance instead of a line after the action. A hint belongs to the first card that shows it
 * (`cardKey`, e.g. the offered cell); a later card of that kind shows none.
 */
import type { HintMessage } from '@rollisle/protocol';
import { useI18n } from '../i18n/I18nProvider.tsx';

const owner = new WeakMap<HintMessage, string>();

/** The concepts of `ON_CARD_CONCEPTS`. */
type OnCardConcept = 'L01' | 'L02' | 'L09';

export function CardHint({
  hint,
  concept,
  cardKey,
}: {
  readonly hint: HintMessage | null;
  readonly concept: OnCardConcept;
  readonly cardKey: string;
}) {
  const { t } = useI18n();
  if (hint === null || hint.concept !== concept) return null;
  const first = owner.get(hint);
  if (first === undefined) owner.set(hint, cardKey);
  else if (first !== cardKey) return null;
  return (
    <p className="card-hint" data-testid="card-hint" data-concept={concept}>
      {t(`hint.${concept}`)}
    </p>
  );
}
