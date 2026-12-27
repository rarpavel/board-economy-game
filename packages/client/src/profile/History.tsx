/**
 * Retention audit r2 M5 (З265): «Останні партії» of the profile, the answer to «що я тут робив минулого тижня»: date,
 * place, XP and with bots or with people. Hidden while the player has no finished match.
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { HistoryEntry } from '../net/history.ts';

export function History({ list }: { readonly list: readonly HistoryEntry[] }) {
  const { t, locale } = useI18n();
  if (list.length === 0) return null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return (
    <section aria-labelledby="history-h" className="profile-panel" data-testid="history">
      <h2 id="history-h" className="profile-sec">
        {t('ui.profile.history.title')}
      </h2>
      <ul className="profile-history">
        {list.map((m) => (
          <li key={m.matchId} data-testid="history-row">
            <span>
              {m.place === 1 ? t('ui.results.won') : t('ui.results.placeTitle', { place: m.place })}
              {' · '}
              {/* Retention audit r3 (З423): «+0 XP» says why. */}
              {m.zero === 'byBot'
                ? t('ui.profile.history.xpZeroBot')
                : t('ui.results.xp', { n: m.xp })}
            </span>
            <span className="meta">
              {date.format(m.finishedAt)}
              {' · '}
              {m.people > 1
                ? t('ui.profile.history.people', { n: m.people })
                : t('ui.profile.history.bots')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
