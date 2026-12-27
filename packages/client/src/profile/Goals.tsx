/**
 * «Цілі тижня» of the profile (UX v2 §4.3 item 3, issue 116 decision 4, issue 114): three goals with progress as text,
 * «Виконано» when done, and «Замінити» on a goal not done yet while the week's one replacement is left (M11; any group
 * since retention audit r1 M7, З148).
 * UI redesign S9 (mockup «Профіль»): a panel with the time left beside the title and a honey bar under each goal.
 */
import { useState } from 'react';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { GoalsView } from '../net/goals.ts';
import { resetsIn } from '../net/league.ts';
import { Icon } from '../ui/index.ts';
import { ConfirmModal } from '../ui/overlay/index.ts';

export interface GoalsProps {
  readonly view: GoalsView;
  readonly busy: boolean;
  readonly onReplace: (slot: number) => void;
}

export function Goals({ view, busy, onReplace }: GoalsProps) {
  const { t } = useI18n();
  const left = resetsIn(Date.parse(view.resetsAt), Date.now());
  /** Menus clarity audit r1 M10: «Замінити» asks first; the week's one replacement cannot be taken back. */
  const [asking, setAsking] = useState<number | null>(null);
  return (
    <section aria-labelledby="goals-h" className="goals profile-panel" data-testid="goals">
      <div className="profile-panel-head">
        <h2 id="goals-h" className="profile-sec">
          {t('ui.goals.title')}
        </h2>
        {/* Scenario audit r3 g5 L-7, as the league: no «0 д». */}
        <p className="meta">
          {left.d === 0
            ? t('ui.goals.leftHours', { h: String(left.h) })
            : t('ui.goals.left', { d: String(left.d), h: String(left.h) })}
        </p>
      </div>
      <ul className="goal-list">
        {view.goals.map((g) => (
          <li key={g.slot} className="goal" data-testid="goal" data-done={g.done}>
            <span className="goal-line">
              <strong>{t(`meta.goal.${g.id}` as MessageKey)}</strong>
              {g.done ? (
                <span className="goal-done">
                  <Icon name="check" size={16} />
                  {t('ui.goals.done')}
                </span>
              ) : (
                <span className="num goal-count">
                  {t('ui.goals.progress', { progress: g.progress, target: g.target })}
                  {/* Clarity audit r4 M18 (spec §25 З444): what the goal gives. */}
                  {view.goalXp !== undefined && ' '}
                  {view.goalXp !== undefined && (
                    <span className="goal-reward" data-testid="goal-reward">
                      {t('ui.goals.reward', { n: view.goalXp })}
                    </span>
                  )}
                </span>
              )}
            </span>
            <span className="goal-bar" aria-hidden="true">
              <b
                style={{
                  width: `${g.target > 0 ? Math.min(100, (100 * g.progress) / g.target) : 0}%`,
                }}
              />
            </span>
            {view.canReplace && !g.done && (
              <button
                type="button"
                className="rl-btn-text goal-replace"
                aria-disabled={busy}
                data-testid="goal-replace"
                onClick={() => !busy && setAsking(g.slot)}
              >
                {t('ui.goals.replace')}
              </button>
            )}
          </li>
        ))}
      </ul>
      {view.canReplace && view.goals.some((g) => !g.done) && (
        <p className="meta" data-testid="goal-replace-free">
          {t('ui.goals.replaceFree')}
        </p>
      )}
      <ConfirmModal
        open={asking !== null}
        title={t('ui.goals.replaceTitle')}
        description={t('ui.goals.replaceText')}
        confirmLabel={t('ui.goals.replace')}
        cancelLabel={t('ui.friends.cancel')}
        busy={busy}
        testId="goal-replace-ask"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (asking !== null) onReplace(asking);
          setAsking(null);
        }}
      />
    </section>
  );
}
