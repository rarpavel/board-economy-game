/**
 * «Цілі тижня» of the profile (UX v2 §4.3 item 3, issue 116 decision 4, issue 114): three goals with progress as text,
 * «Виконано» when done, and «Замінити» on a «Гра» goal not done yet while the week's one replacement is left (M11).
 */
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { GoalsView } from '../net/goals.ts';

export interface GoalsProps {
  readonly view: GoalsView;
  readonly busy: boolean;
  readonly onReplace: (slot: number) => void;
}

export function Goals({ view, busy, onReplace }: GoalsProps) {
  const { t, locale } = useI18n();
  const date = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <section aria-labelledby="goals-h" className="goals" data-testid="goals">
      <h2 id="goals-h">{t('ui.goals.title')}</h2>
      <p className="meta">{t('ui.goals.resets', { date: date.format(new Date(view.resetsAt)) })}</p>
      <ul className="ach-list">
        {view.goals.map((g) => (
          <li key={g.slot} className="rl-row" data-testid="goal" data-done={g.done}>
            <span aria-hidden="true">{g.done ? '✓' : '○'}</span>
            <span className="grow">
              <strong>{t(`meta.goal.${g.id}` as MessageKey)}</strong>
              <span className="meta">
                {g.done
                  ? t('ui.goals.done')
                  : t('ui.goals.progress', { progress: g.progress, target: g.target })}
              </span>
            </span>
            {view.canReplace && g.group === 'game' && !g.done && (
              <button type="button" aria-disabled={busy} onClick={() => !busy && onReplace(g.slot)}>
                {t('ui.goals.replace')}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
