/**
 * «Досягнення · 12 з 30» of the profile (UX v2 §4.3 item 4, issue 116 decision 4): the three groups, each achievement
 * with its condition, the reward and either the unlock date or the progress. Open and locked differ in text and icon,
 * not only in opacity.
 */
import { achievementReward } from '@rollisle/skins';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { AchievementView } from '../net/achievements.ts';

const GROUPS = [
  ['G', 'game'],
  ['S', 'social'],
  ['C', 'collection'],
] as const;

export function Achievements({ list }: { readonly list: readonly AchievementView[] }) {
  const { t, locale } = useI18n();
  const open = list.filter((a) => a.unlockedAt !== null).length;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return (
    <section aria-labelledby="ach-h" className="achievements" data-testid="achievements">
      <h2 id="ach-h">
        {t('ui.ach.title')} · {t('ui.ach.count', { n: open, total: list.length })}
      </h2>
      {GROUPS.map(([prefix, group]) => {
        const items = list.filter((a) => a.id.startsWith(prefix));
        if (items.length === 0) return null;
        return (
          <div key={group} role="group" aria-label={t(`ui.ach.group.${group}`)}>
            <h3>{t(`ui.ach.group.${group}`)}</h3>
            <ul className="ach-list">
              {items.map((a) => {
                const reward = achievementReward(a.id)?.name?.[locale] ?? null;
                return (
                  <li
                    key={a.id}
                    className="rl-row"
                    data-testid="achievement"
                    data-open={a.unlockedAt !== null}
                  >
                    <span aria-hidden="true">{a.unlockedAt !== null ? '★' : '🔒'}</span>
                    <span className="grow">
                      <strong>{t(`meta.ach.${a.id}.name` as MessageKey)}</strong>
                      <span className="meta">{t(`meta.ach.${a.id}.desc` as MessageKey)}</span>
                      {reward !== null && (
                        <span className="meta">{t('ui.ach.reward', { name: reward })}</span>
                      )}
                      <span className="meta">
                        {a.unlockedAt !== null
                          ? t('ui.ach.unlocked', { date: date.format(new Date(a.unlockedAt)) })
                          : t('ui.ach.locked', { count: a.count, target: a.target })}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
