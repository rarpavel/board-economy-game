/** Spec §25 З970: the advice itself and what finds it; loaded on the tap (MatchAdvice.tsx), with the bots' code. */
import { findAdvice, type Advice, type AdviceInput } from '@rollisle/bots/advice';
import type { SeatId } from '@rollisle/engine';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from '../match/seatNames.ts';
import type { Replay } from '../net/matchReplay.ts';
import type { StoryGroupId } from '../net/story.ts';

export interface AdviceListProps {
  readonly advice: readonly Advice[];
  readonly cellLabel: (cell: number) => string;
  readonly groupLabel: (group: StoryGroupId) => string;
}

/** Lots named in one advice; the rest are only counted. */
const LOTS_NAMED = 2;

/** Lets the screen draw and answer taps between two steps; a card that is gone stops the search. */
const nextTask = (live: () => boolean) => async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, 0));
  if (!live()) throw new Error('closed');
};

export const adviceOf = (replay: Replay, live: () => boolean): Promise<readonly Advice[]> =>
  findAdvice(
    {
      seat: replay.seat as SeatId,
      config: replay.config as AdviceInput['config'],
      // The wire's schema is the engine's projection; only optional fields are typed apart.
      frames: replay.frames as AdviceInput['frames'],
      own: replay.own ?? [],
    },
    nextTask(live),
  );

export function AdviceList({ advice, cellLabel, groupLabel }: AdviceListProps) {
  const { t, locale } = useI18n();
  const nick = useSeatName();
  const amount = (n: number): string => formatAmount(locale, n);
  const text = (a: Advice): string => {
    switch (a.kind) {
      case 'build':
        return t('ui.advice.build', {
          group: groupLabel(a.group),
          cell: cellLabel(a.cell),
          turns: a.turns,
          cash: amount(a.cash),
          rent: amount(a.rent),
          rentNext: amount(a.rentNext),
        });
      case 'offer':
        return t('ui.advice.offer', {
          group: groupLabel(a.group),
          cell: cellLabel(a.cell),
          nick: nick(a.owner),
          turns: a.turns,
          price: amount(a.price),
        });
      case 'lots':
        return t('ui.advice.lots', {
          n: a.lots.length,
          lots: [...a.lots]
            .sort((x, y) => y.nominal - y.price - (x.nominal - x.price))
            .slice(0, LOTS_NAMED)
            .map((l) =>
              t('ui.advice.lot', {
                cell: cellLabel(l.cell),
                price: amount(l.price),
                full: amount(l.nominal),
              }),
            )
            .join(', '),
        });
    }
  };
  if (advice.length === 0)
    return (
      <p className="advice-note" data-testid="advice-none">
        {t('ui.advice.none')}
      </p>
    );
  return (
    <>
      <p className="advice-note">{t('ui.advice.note')}</p>
      <ol className="advice-list" data-testid="advice-list">
        {advice.map((a) => (
          <li key={`${a.kind}:${a.frame}`}>
            <b>{t('ui.plan.round', { round: String(a.round) })}</b> {text(a)}
          </li>
        ))}
      </ol>
    </>
  );
}
