/**
 * «Нагадаємо» (C20, texts-v1 §4.5): three cards, «Далі» through them, «Пропустити» at any point. `{limit}` is the
 * default limit of a new room (texts-v1 §4 «Звідки {limit}»).
 */
import { useState } from 'react';
import { defaultLimitMin } from '@rollisle/protocol';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button, ContextButton } from '../ui/index.ts';
import { StepDots } from './Onboarding.tsx';
import './onboarding.css';

const CARDS = [1, 2, 3] as const;
/** The hub's default room size (Home: 4 seats). */
const DEFAULT_SEATS = 4;
const BRAND = 'Rollisle';

export function Remind({ onDone }: { readonly onDone: () => void }) {
  const { t } = useI18n();
  const [i, setI] = useState(0);
  const n = CARDS[i] ?? 1;
  const last = i === CARDS.length - 1;
  return (
    <main className="screen rl-onb" data-testid="remind">
      <p className="rl-onb-brand" aria-hidden="true">
        {BRAND}
      </p>
      <section className="rl-card rl-onb-card" aria-labelledby="remind-title">
        <StepDots at={i} count={CARDS.length} />
        <p className="visually-hidden">
          {i + 1} / {CARDS.length}
        </p>
        <h1 id="remind-title" className="rl-onb-title">
          {t(`onb.remind.${n}.title` as MessageKey)}
        </h1>
        <p>{t(`onb.remind.${n}.text` as MessageKey, { limit: defaultLimitMin(DEFAULT_SEATS) })}</p>
        <ContextButton onClick={() => (last ? onDone() : setI(i + 1))}>
          {t('onb.next')}
        </ContextButton>
        {!last && (
          <Button variant="text" onClick={onDone}>
            {t('onb.remind.skip')}
          </Button>
        )}
      </section>
    </main>
  );
}
