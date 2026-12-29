/** З650: «Твоя статистика» of the profile, the player's own numbers; a newcomer sees what will appear here. */
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { ProfileStats } from '../net/stats.ts';

export function Stats({ stats }: { readonly stats: ProfileStats }) {
  const { t, locale } = useI18n();
  const rows: readonly (readonly [string, string])[] = [
    [t('ui.profile.stats.matches'), formatAmount(locale, stats.matches)],
    [t('ui.profile.stats.wins'), formatAmount(locale, stats.wins)],
    ...(stats.role === null
      ? []
      : [[t('ui.profile.stats.role'), t(`role.${stats.role}.name`)] as const]),
    ...(stats.topRent === undefined
      ? []
      : [[t('ui.profile.stats.topRent'), formatAmount(locale, stats.topRent)] as const]),
    [t('ui.profile.stats.rents'), formatAmount(locale, stats.rents)],
  ];
  return (
    <section aria-labelledby="stats-h" className="profile-panel" data-testid="stats">
      <h2 id="stats-h" className="profile-sec">
        {t('ui.profile.stats.title')}
      </h2>
      {stats.matches === 0 ? (
        <p className="meta profile-stats-empty">{t('ui.profile.stats.empty')}</p>
      ) : (
        <dl className="profile-stats">
          {rows.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
