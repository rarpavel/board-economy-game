/** The line of a turning point (texts-v1 §4.290): on the story's card and in the replay (З790). */
import { formatAmount, type Locale } from '../i18n/i18n.ts';
import type { StoryGroupId } from '../net/story.ts';
import type { Moment } from './story.ts';
import type { Translate } from '../i18n/i18n.ts';

export interface MomentWords {
  readonly t: Translate;
  readonly locale: Locale;
  readonly you: number;
  readonly nick: (seat: number) => string;
  readonly cellLabel: (cell: number) => string;
  readonly groupLabel: (group: StoryGroupId) => string;
}

export function momentText(m: Moment, w: MomentWords): string {
  const { t, you, nick } = w;
  const amount = (n: number): string => formatAmount(w.locale, n);
  switch (m.kind) {
    case 'lead':
      return m.seat === you
        ? t('ui.story.lead.you')
        : t('ui.story.lead.other', { nick: nick(m.seat) });
    case 'group': {
      const what = { group: w.groupLabel(m.group), amount: amount(m.amount) };
      return m.seat === you
        ? t('ui.story.group.you', what)
        : t('ui.story.group.other', { ...what, nick: nick(m.seat) });
    }
    case 'paid':
    case 'got':
      return t(`ui.story.${m.kind}`, {
        amount: amount(m.amount),
        cell: w.cellLabel(m.cell),
        nick: nick(m.seat),
      });
    default:
      return t(`ui.story.${m.kind}`);
  }
}
