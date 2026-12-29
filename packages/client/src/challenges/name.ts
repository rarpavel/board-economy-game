/** What a challenge is called: one of the six by its name, the challenge of a day by its date (texts §4.426, §4.490). */
import { isDay, type DayId } from '@rollisle/protocol/day';
import type { Locale, Translate } from '../i18n/i18n.ts';
import type { ChallengeKey } from './progress.ts';

const TAG: Readonly<Record<Locale, string>> = { uk: 'uk-UA', en: 'en-GB' };

/** «29 грудня». */
export const dayText = (locale: Locale, day: DayId): string =>
  new Intl.DateTimeFormat(TAG[locale], { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );

export const challengeName = (t: Translate, locale: Locale, id: ChallengeKey): string =>
  isDay(id) ? t('ui.daily.name', { date: dayText(locale, id) }) : t(`ui.challenge.${id}.name`);
