/**
 * «Ліга» on the friends screen (UX v2 §4.1, meta-game §6, issue 115): «Тиждень | Весь час», rows with place, nick
 * and points (week) or wins and games (all time), the own row pinned at the bottom when it is past the visible
 * rows, the reset countdown and, for a guest, the call to link a sign-in. The place shows only with 2+ people.
 * Mockup H02: «Ліга тижня» with the countdown beside it, the points rule under the tabs, an initials avatar per row.
 * UI redesign S9: a panel with a cup, the countdown as a chip, places 1–3 as honey, cream and clay medals, the own row
 * in honey.
 */
import { useEffect, useId, useState } from 'react';
import { ENDPOINT, hubToken } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { Translate } from '../i18n/i18n.ts';
import {
  loadLeague,
  resetsIn,
  type LeagueRow,
  type LeagueTab,
  type LeagueView,
} from '../net/league.ts';
import { Banner, Button, Icon, Tabs, tabId } from '../ui/index.ts';
import './friends.css';

/** Rows shown before the own row is pinned below them (UX v2 §4.1). */
const VISIBLE_ROWS = 10;

/** Scenario audit r3 g5 L-7: «До скидання 0 д 22 год» drops the zero days. */
function resetsLine(t: Translate, resetsAt: number): string {
  const left = resetsIn(resetsAt, Date.now());
  return left.d === 0
    ? t('ui.league.resetsHours', { h: String(left.h) })
    : t('ui.league.resets', mapStrings(left));
}

export function League({
  fetchFn = fetch,
  onLink,
}: {
  readonly fetchFn?: typeof fetch;
  /** Scenario audit g6 / clarity M: the guest's call opens «Профіль → Акаунт» on the linking form. */
  readonly onLink?: () => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<LeagueTab>('week');
  const tabs = useId();
  const panel = `${tabs}-panel`;
  const [view, setView] = useState<LeagueView | null | 'loading'>('loading');

  useEffect(() => {
    let live = true;
    setView('loading');
    void hubToken(fetchFn).then(async (token) => {
      const v = token === null ? null : await loadLeague(ENDPOINT, token, tab, fetchFn);
      if (live) setView(v);
    });
    return () => {
      live = false;
    };
  }, [tab, fetchFn]);

  const row = (r: LeagueRow, places: boolean) => (
    <li
      key={r.userId}
      className={`league-row${r.me ? ' me' : ''}`}
      data-testid="league-row"
      // Clarity audit M5: no medal for a week with 0 points (all-time rows always rank by wins and games).
      data-place={places && r.place <= 3 && (tab !== 'week' || r.points > 0) ? r.place : undefined}
    >
      {places && <span className="num place">{r.place}</span>}
      {/* Decorative: the initials come from CSS so the row's text stays «place nick points». */}
      <span className="league-av" aria-hidden="true" data-initials={initialsOf(r.nick)} />
      <span className="grow league-nick">{r.nick}</span>
      <span className="num league-score">
        {tab === 'week'
          ? t('ui.league.points', { n: r.points })
          : t('ui.league.wins', { wins: r.wins, matches: r.matches })}
      </span>
    </li>
  );

  return (
    <section aria-labelledby="league-h" className="league-panel" data-testid="league">
      <div className="league-head">
        <h2 id="league-h">
          <Icon name="cup" size={22} />
          {t('ui.league.title')}
        </h2>
        {view !== null && view !== 'loading' && view.tab === 'week' && view.resetsAt !== null && (
          <p className="league-resets" data-testid="league-resets">
            {resetsLine(t, view.resetsAt)}
          </p>
        )}
      </div>
      <Tabs
        label={t('ui.league.tab.league')}
        items={[
          { id: 'week', label: t('ui.league.week') },
          { id: 'all', label: t('ui.league.all') },
        ]}
        value={tab}
        onChange={setTab}
        controls={panel}
        idPrefix={tabs}
      />
      {view === 'loading' && <p role="status" className="meta" />}
      {view === null && (
        <Banner tone="hint" role="alert" testId="league-offline">
          {t('ui.hub.noConnection')}
        </Banner>
      )}
      {view !== null && view !== 'loading' && (
        <div role="tabpanel" id={panel} aria-labelledby={tabId(tabs, tab)}>
          {view.tab === 'week' && (
            <p className="meta league-rule" data-testid="league-rule">
              {t('ui.league.rule')}
            </p>
          )}
          {/* Clarity audit r4 M14 (spec §25 З442): one sentence in view, the rest folds under «Коли партія йде в лігу». */}
          {view.tab === 'week' && (
            <details className="league-more" data-testid="league-more">
              <summary>{t('ui.league.more')}</summary>
              <p className="meta league-rule" data-testid="league-counts">
                {t('ui.league.counts')}
              </p>
            </details>
          )}
          <ol className="league" data-testid="league-rows">
            {(() => {
              const places = view.rows.length >= 2;
              const top = view.rows.slice(0, VISIBLE_ROWS);
              const mine = view.rows.find((r) => r.me);
              const pinned = mine !== undefined && !top.includes(mine) ? mine : null;
              return (
                <>
                  {top.map((r) => row(r, places))}
                  {pinned !== null && row(pinned, places)}
                </>
              );
            })()}
          </ol>
          {view.linkToCompete && (
            <p className="league-guest" data-testid="league-guest">
              {onLink === undefined ? (
                t('ui.league.guest')
              ) : (
                <Button
                  variant="text"
                  className="league-guest-link"
                  data-testid="league-guest-link"
                  onClick={onLink}
                >
                  {t('ui.league.guest')}
                </Button>
              )}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function mapStrings(v: { readonly d: number; readonly h: number }): { d: string; h: string } {
  return { d: String(v.d), h: String(v.h) };
}

/** Up to two initials from the first two words of a nick (H02: «ОК», «ГЛ»); a single word gives one letter. */
export function initialsOf(nick: string): string {
  return nick
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((w) => [...w][0] ?? '')
    .join('')
    .toLocaleUpperCase();
}
