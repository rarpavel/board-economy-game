/**
 * Retention audit r2 M5 (З265): «Останні партії» of the profile, the answer to «що я тут робив минулого тижня»: date,
 * place, XP and with bots or with people. Hidden while the player has no finished match. A row opens the match (З750).
 */
import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { HistoryEntry } from '../net/history.ts';
import { Button, Icon } from '../ui/index.ts';
import { PastMatchSheet, type PastMatchSheetProps } from './PastMatchSheet.tsx';

export interface HistoryProps extends Pick<PastMatchSheetProps, 'load' | 'loadPack'> {
  readonly list: readonly HistoryEntry[];
}

export function History({ list, ...loaders }: HistoryProps) {
  const { t, locale } = useI18n();
  /** The match in the sheet; it stays while the sheet slides out. */
  const [match, setMatch] = useState<HistoryEntry | null>(null);
  const [open, setOpen] = useState(false);
  if (list.length === 0) return null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const result = (m: HistoryEntry): string =>
    m.place === 1 ? t('ui.results.won') : t('ui.results.placeTitle', { place: m.place });
  // Retention audit r3 (З423): «+0 XP» says why.
  const xp = (m: HistoryEntry): string =>
    m.zero === 'byBot' ? t('ui.profile.history.xpZeroBot') : t('ui.results.xp', { n: m.xp });
  const company = (m: HistoryEntry): string =>
    m.people > 1 ? t('ui.profile.history.people', { n: m.people }) : t('ui.profile.history.bots');
  return (
    <section aria-labelledby="history-h" className="profile-panel" data-testid="history">
      <h2 id="history-h" className="profile-sec">
        {t('ui.profile.history.title')}
      </h2>
      <ul className="profile-history">
        {list.map((m) => (
          <li key={m.matchId} data-testid="history-row">
            <Button
              variant="text"
              className="history-open"
              aria-haspopup="dialog"
              onClick={() => {
                setMatch(m);
                setOpen(true);
              }}
            >
              <span className="history-text">
                <span>
                  {result(m)}
                  {' · '}
                  {xp(m)}
                </span>
                <span className="meta">
                  {date.format(m.finishedAt)}
                  {' · '}
                  {company(m)}
                </span>
              </span>
              <Icon name="back" size={18} className="history-go" />
            </Button>
          </li>
        ))}
      </ul>
      <PastMatchSheet
        {...loaders}
        matchId={open && match !== null ? match.matchId : null}
        title={match === null ? '' : result(match)}
        lines={match === null ? [] : [xp(match), date.format(match.finishedAt), company(match)]}
        onClose={() => setOpen(false)}
      />
    </section>
  );
}
