/** The table and the goal's words of a challenge, one of the six or of a day (spec §25 З950, З1020; texts §4.490). */
import { challengeById, type ChallengeTable } from '@rollisle/protocol/challenges';
import { dailyTable } from '@rollisle/protocol/daily';
import { isDay } from '@rollisle/protocol/day';
import type { Translate } from '../i18n/i18n.ts';
import type { ChallengeKey } from './progress.ts';

export const tableOf = (id: ChallengeKey): ChallengeTable =>
  isDay(id) ? dailyTable(id) : challengeById(id);

export function goalText(t: Translate, id: ChallengeKey): string {
  if (!isDay(id)) return t(`ui.challenge.${id}.goal`);
  const { goal, rounds } = dailyTable(id);
  switch (goal.kind) {
    case 'levels':
      return t('ui.daily.goal.levels', { n: goal.levels, rounds });
    case 'debtFree':
      return t('ui.daily.goal.debtFree', { cash: goal.cash, rounds });
    case 'group':
    case 'lead':
    case 'lastStanding':
      return t(`ui.daily.goal.${goal.kind}`, { rounds });
  }
}
