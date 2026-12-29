/**
 * The list of «Випробування» (spec §25 З950, texts §4.425–§4.426), easy to hard, all open from the start. Loaded when
 * the player opens it (ChallengeCard).
 */
import { CHALLENGES } from '@rollisle/protocol/challenges';
import type { ChallengeId } from '@rollisle/protocol';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Badge, Button, Icon } from '../ui/index.ts';
import { DailyCard, type DailyProps } from './DailyCard.tsx';
import './challenges.css';

export function ChallengeList({
  passed,
  busy,
  daily,
  onStart,
}: {
  readonly passed: readonly ChallengeId[];
  readonly busy: boolean;
  /** З1020: the challenge of the day, above the six; absent where a match on the device cannot start. */
  readonly daily?: Omit<DailyProps, 'busy'> | undefined;
  readonly onStart: (id: ChallengeId) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {daily !== undefined && <DailyCard {...daily} busy={busy} />}
      <ol className="challenge-list" data-testid="challenge-list">
        {CHALLENGES.map((c) => {
          const done = passed.includes(c.id);
          return (
            <li key={c.id} className="rl-card challenge-item" data-testid={`challenge-${c.id}`}>
              <h3 id={`challenge-${c.id}-h`}>{t(`ui.challenge.${c.id}.name`)}</h3>
              <p className="challenge-marks">
                <Badge>{t(`ui.challenge.${c.difficulty}`)}</Badge>
                {done && (
                  <span className="challenge-done" data-testid="challenge-done">
                    <Icon name="check" size={16} />
                    {t('ui.challenge.passed')}
                  </span>
                )}
              </p>
              <p id={`challenge-${c.id}-goal`}>{t(`ui.challenge.${c.id}.goal`)}</p>
              <Button
                variant={done ? 'secondary' : 'primary'}
                disabled={busy}
                aria-describedby={`challenge-${c.id}-h`}
                onClick={() => onStart(c.id)}
              >
                {t(done ? 'ui.challenge.again' : 'ui.challenge.start')}
              </Button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
