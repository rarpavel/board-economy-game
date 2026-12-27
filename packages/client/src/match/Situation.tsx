/**
 * «Твоя ситуація» (texts-v1 §4.6, §4.46; UX v2 §6.11 «Друг посеред партії»): three cards, one at a time, for a friend
 * who took a bot's seat through «Покликати друга». The numbers are live; «Готово» closes them for this match.
 */
import { useState } from 'react';
import type { SkinManifest } from '@rollisle/skins';
import { CardSeen } from '../analytics/CardSeen.tsx';
import { playerOfSeat, type Config, type State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button, ContextButton } from '../ui/index.ts';
import { buyCardModel } from './buyCard.ts';
import { clockText } from './results.ts';
import { situationOf } from './situation.ts';

const CARDS = 3;
const CARD_IDS = ['situation_1', 'situation_2', 'situation_3'] as const;

export function Situation({
  state,
  config,
  seat,
  clockMs,
  skin,
}: {
  readonly state: State;
  readonly config: Config;
  readonly seat: State['seats'][number]['seat'];
  readonly clockMs: number;
  readonly skin: SkinManifest | null;
}) {
  const { t, locale } = useI18n();
  const [card, setCard] = useState(1);
  const [done, setDone] = useState(false);
  const s = situationOf(state, config, seat);
  if (done || s === null) return null;
  const last = card === CARDS;
  const title = t(`ui.situation.${card}.title` as MessageKey, {
    seat: t('ui.situation.seat', { n: String(playerOfSeat(seat)) }),
  });
  let text: string;
  if (card === 1) {
    text = t('ui.situation.1.text', {
      'role.name': s.role === null ? '—' : t(`role.${s.role}.name`),
      cash: formatAmount(locale, s.cash),
      n: s.objects,
    });
  } else if (card === 2) {
    text =
      s.group === null
        ? t('ui.situation.2.none')
        : t('ui.situation.2.text', {
            'group.name': buyCardModel(config, s.group.cell, skin, locale)?.groupName ?? s.group.id,
            k: String(s.group.k),
          });
  } else {
    text = t('ui.situation.3.text', {
      round: String(s.round),
      clock: clockText(Math.min(clockMs, config.limitMin * 60000)),
      limit: String(config.limitMin),
      place: String(s.place),
      players: String(s.players),
    });
  }
  return (
    <section
      className="rl-card rule-card situation-card"
      aria-labelledby="situation-h"
      data-testid="situation"
    >
      <CardSeen card={CARD_IDS[card - 1] ?? 'situation_1'} />
      <p className="meta" aria-hidden="true">
        {card} / {CARDS}
      </p>
      <h2 id="situation-h" aria-live="polite">
        {title}
      </h2>
      <p data-testid="situation-text">{text}</p>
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
