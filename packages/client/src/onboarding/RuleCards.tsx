/**
 * Four rule cards in the waiting room (#95 decision 6, texts-v1 §4.3): only the member marked new (#68 «Новачок»,
 * D132) sees them, one at a time with «Назад» / «Далі» and «Готово» on the last.
 */
import { useEffect, useRef, useState } from 'react';
import { analytics } from '../analytics/instance.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { MessageKey } from '../i18n/i18n.ts';
import { Button } from '../ui/index.ts';

const CARDS = 4;
const CARD_IDS = ['room_1', 'room_2', 'room_3', 'room_4'] as const;

export function RuleCards({ limit }: { readonly limit: number }) {
  const { t } = useI18n();
  const [card, setCard] = useState(1);
  const [done, setDone] = useState(false);
  // issue 100, texts-v1 §10 `rules_card_view`: each card once per waiting room (StrictMode runs effects twice).
  const viewed = useRef(new Set<number>());
  useEffect(() => {
    const id = CARD_IDS[card - 1];
    if (done || id === undefined || viewed.current.has(card)) return;
    viewed.current.add(card);
    analytics().track('rules_card_view', { card: id, action: 'view' });
  }, [card, done]);
  if (done) return null;
  const last = card === CARDS;
  return (
    <section className="rl-card rule-card" aria-labelledby="rule-card-h" data-testid="rule-card">
      {/* Re-audit clarity r1 H6: «1 / 4» read as «1 player of 4»; it is a page of the rules. */}
      <p className="meta" aria-hidden="true">
        {t('ui.rules.counter', { card, total: CARDS })}
      </p>
      <h2 id="rule-card-h" aria-live="polite">
        {t(`onb.rules.${card}.title` as MessageKey)}
      </h2>
      <p>{t(`onb.rules.${card}.text` as MessageKey, { limit })}</p>
      {/* Menus clarity check r1: «20 хв за годинником» next to «близько 50 хв»; the card says why both are true. */}
      {card === 1 && <p className="meta">{t('ui.tempo.realNote')}</p>}
      <div className="card-actions">
        {card > 1 && (
          <Button variant="text" onClick={() => setCard((c) => c - 1)}>
            {t('ui.room.back')}
          </Button>
        )}
        {/* Round-3 audit u2 L9: one main action on the room screen («Старт»); paging the cards is a plain button. */}
        <Button onClick={() => (last ? setDone(true) : setCard((c) => c + 1))}>
          {t(last ? 'onb.rules.done' : 'onb.next')}
        </Button>
      </div>
    </section>
  );
}
