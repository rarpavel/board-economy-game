/** «Випробування дня» (spec §25 З1020, texts §4.490): today's goal, whether it is passed, and the way in. */
import { useEffect, useState } from 'react';
import { dayOf, type DayId } from '@rollisle/protocol/day';
import { savedDeviceMatch } from '../device/deviceMatch.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button, Icon } from '../ui/index.ts';
import { goalText, tableOf } from './daily.ts';
import { dayText } from './name.ts';
import { dailyPassed } from './progress.ts';

export interface DailyProps {
  readonly busy: boolean;
  /** The sheet already says that an unfinished match on the device gives way. */
  readonly warned: boolean;
  /** Today's date, or `'saved'` to go on with today's unfinished one. */
  readonly onStart: (what: DayId | 'saved') => void;
}

export function DailyCard({ busy, warned, onStart }: DailyProps) {
  const { t, locale } = useI18n();
  const [day, setDay] = useState(() => dayOf(new Date()));
  // The sheet can stay open past midnight, on a phone put away most of all.
  useEffect(() => {
    const turn = (): void => setDay(dayOf(new Date()));
    document.addEventListener('visibilitychange', turn);
    return () => document.removeEventListener('visibilitychange', turn);
  }, []);
  const [saved] = useState(() => savedDeviceMatch());
  const passed = dailyPassed(day);
  const goesOn = saved?.challenge === day;
  return (
    <section
      className="rl-card challenge-item challenge-day"
      aria-labelledby="challenge-day-h"
      data-testid="challenge-day"
    >
      <h3 id="challenge-day-h">{t('ui.daily.title')}</h3>
      <p className="challenge-marks">
        <span className="meta">{dayText(locale, day)}</span>
        {passed !== null && (
          <span className="challenge-done" data-testid="daily-done">
            <Icon name="check" size={16} />
            {t('ui.daily.passed', { n: passed, total: tableOf(day).rounds })}
          </span>
        )}
      </p>
      <p>{goalText(t, day)}</p>
      <p className="meta">{t('ui.daily.note')}</p>
      {saved !== null && !goesOn && !warned && <p className="meta">{t('ui.device.replaces')}</p>}
      <Button
        variant={passed === null ? 'primary' : 'secondary'}
        disabled={busy}
        aria-describedby="challenge-day-h"
        data-testid="daily-start"
        onClick={() => {
          const today = dayOf(new Date());
          if (goesOn) onStart('saved');
          // Midnight passed: the card shows the new goal first.
          else if (today !== day) setDay(today);
          else onStart(day);
        }}
      >
        {t(
          goesOn
            ? 'ui.device.continue'
            : passed === null
              ? 'ui.challenge.start'
              : 'ui.challenge.again',
        )}
      </Button>
    </section>
  );
}
