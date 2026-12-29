/**
 * Spec §25 З1000: the device goes from hand to hand. The card names who takes it and why; until they tap, the screen
 * shows only what everyone at the table may see.
 */
import { useEffect, useRef } from 'react';
import type { TableAsk } from '../device/deviceLink.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { focusIfFree } from '../plan/matchKeys.ts';
import { DecisionCard } from '../ui/hud/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { ContextButton } from '../ui/index.ts';
import { SeatPortrait } from './SeatPortrait.tsx';
import { useSeatName } from './seatNames.ts';

type Pass = Extract<TableAsk, { kind: 'pass' }>;

/** The last tap of the player before must not take the device for the next one. */
export const TAKE_GUARD_MS = 500;

export function PassCard({
  ask,
  phone,
  onTake,
}: {
  readonly ask: Pass;
  /** A phone is passed on; a bigger screen usually stays where it is. */
  readonly phone: boolean;
  readonly onTake: (seat: Pass['to']) => void;
}) {
  const { t } = useI18n();
  const seatName = useSeatName();
  const shownAt = useRef(performance.now());
  const heading = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (heading.current !== null) focusIfFree(document, heading.current);
  }, []);
  const title = t(phone ? 'ui.pass.title' : 'ui.pass.screen', { name: seatName(ask.to) });
  return (
    <DecisionCard
      className="pass-card"
      testId="pass-card"
      tone="honey"
      label={title}
      icon={<Icon name="people" />}
      title={
        <span ref={heading} tabIndex={-1}>
          {title}
        </span>
      }
    >
      <div className="pass-who">
        <SeatPortrait seat={ask.to} size="sm" />
        <p className="pass-why" data-testid="pass-why">
          {t(`ui.pass.why.${ask.why}`, { from: ask.from === undefined ? '' : seatName(ask.from) })}
        </p>
      </div>
      <div className="card-actions">
        <ContextButton
          data-testid="pass-take"
          onClick={() => {
            if (performance.now() - shownAt.current >= TAKE_GUARD_MS) onTake(ask.to);
          }}
        >
          {t('ui.pass.take')}
        </ContextButton>
      </div>
    </DecisionCard>
  );
}
