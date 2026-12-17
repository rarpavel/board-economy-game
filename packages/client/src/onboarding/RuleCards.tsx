/**
 * Four rule cards in the waiting room (#95 decision 6, texts-v1 §4.3): only the member marked new (#68 «Новачок»,
 * D132) sees them, one at a time with «Назад» / «Далі» and «Готово» on the last.
 */
import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { MessageKey } from '../i18n/i18n.ts';
import { Button, ContextButton } from '../ui/index.ts';

const CARDS = 4;

export function RuleCards({ limit }: { readonly limit: number }) {
  const { t } = useI18n();
  const [card, setCard] = useState(1);
  const [done, setDone] = useState(false);
  if (done) return null;
  const last = card === CARDS;
  return (
    <section className="rl-card rule-card" aria-labelledby="rule-card-h" data-testid="rule-card">
      <p className="meta" aria-hidden="true">
        {card} / {CARDS}
      </p>
      <h2 id="rule-card-h" aria-live="polite">
        {t(`onb.rules.${card}.title` as MessageKey)}
      </h2>
      <p>{t(`onb.rules.${card}.text` as MessageKey, { limit })}</p>
      <div className="card-actions">
        {card > 1 && (
          <Button variant="text" onClick={() => setCard((c) => c - 1)}>
            {t('ui.room.back')}
          </Button>
        )}
        <ContextButton onClick={() => (last ? setDone(true) : setCard((c) => c + 1))}>
          {t(last ? 'onb.rules.done' : 'onb.next')}
        </ContextButton>
      </div>
    </section>
  );
}
