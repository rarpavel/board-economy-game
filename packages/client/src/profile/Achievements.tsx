/**
 * «Досягнення · 12 з 30» of the profile (UX v2 §4.3 item 4, issue 116 decision 4): the groups, each achievement
 * with its condition, the reward and either the unlock date or the progress. Open and locked differ in text and icon,
 * not only in opacity. UI redesign S9 (mockup «Профіль»): a panel, each achievement with a medal (honey star when
 * open, grey lock while locked). З910: a fourth group for the fields, and which fields «every field» still needs. Round 2: each group folds (`<details>`) to its name and «n з m».
 */
import { achievementReward } from '@rollisle/skins';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { AchievementView } from '../net/achievements.ts';
import { skinName } from '../og/og.ts';
import { Badge, Icon } from '../ui/index.ts';

const GROUPS = [
  ['G', 'game'],
  ['S', 'social'],
  ['C', 'collection'],
  ['F', 'field'],
] as const;

export function Achievements({
  list,
  fresh = [],
}: {
  readonly list: readonly AchievementView[];
  /** З1042: ids opened since the last visit; their group starts open and they say «Нове». */
  readonly fresh?: readonly string[];
}) {
  const { t, locale } = useI18n();
  const open = list.filter((a) => a.unlockedAt !== null).length;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return (
    <section
      aria-labelledby="ach-h"
      className="achievements profile-panel"
      data-testid="achievements"
    >
      <h2 id="ach-h" className="profile-sec">
        {t('ui.ach.title')}
        <span className="profile-count">
          {' · '}
          {t('ui.ach.count', { n: open, total: list.length })}
        </span>
      </h2>
      {GROUPS.map(([prefix, group]) => {
        const items = list.filter((a) => a.id.startsWith(prefix));
        if (items.length === 0) return null;
        const openInGroup = items.filter((a) => a.unlockedAt !== null).length;
        // Round 2 (u1 M3, u2 L10): 30 achievements made the profile six screens long; each group folds to its name and
        // count, and a tap opens it.
        return (
          <details
            key={group}
            className="ach-group"
            data-testid="ach-group"
            open={items.some((a) => fresh.includes(a.id))}
          >
            <summary className="ach-group-sum">
              <span className="profile-sub">{t(`ui.ach.group.${group}`)}</span>
              <span className="profile-count">
                {t('ui.ach.count', { n: openInGroup, total: items.length })}
              </span>
            </summary>
            <ul className="ach-list">
              {items.map((a) => {
                const reward = achievementReward(a.id)?.name?.[locale] ?? null;
                const isOpen = a.unlockedAt !== null;
                return (
                  <li key={a.id} className="ach" data-testid="achievement" data-open={isOpen}>
                    <span className="ach-medal" aria-hidden="true">
                      <Icon name={isOpen ? 'star' : 'lock'} size={22} />
                    </span>
                    <span className="grow">
                      <strong>{t(`meta.ach.${a.id}.name` as MessageKey)}</strong>
                      {fresh.includes(a.id) && (
                        <>
                          {' '}
                          <Badge>{t('ui.ach.new')}</Badge>
                        </>
                      )}
                      <span className="meta">{t(`meta.ach.${a.id}.desc` as MessageKey)}</span>
                      {reward !== null && (
                        <span className="meta">{t('ui.ach.reward', { name: reward })}</span>
                      )}
                      {!isOpen && a.count > 0 && a.left !== undefined && a.left.length > 0 && (
                        <span className="meta">
                          {t('ui.ach.fieldsLeft', {
                            names: a.left.map((skin) => skinName(t, skin)).join(', '),
                          })}
                        </span>
                      )}
                      <span className="meta ach-state">
                        {a.unlockedAt !== null
                          ? t('ui.ach.unlocked', { date: date.format(new Date(a.unlockedAt)) })
                          : t('ui.ach.locked', { count: a.count, target: a.target })}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </section>
  );
}
