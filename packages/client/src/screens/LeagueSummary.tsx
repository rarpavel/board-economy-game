/**
 * Monday «Підсумок тижня» in the hub (issue 115 decision 5, D202, M15): the top 3 see their place and points, the
 * rest the number of league games; shown once, then `POST /api/league/summary/seen`. No rewards.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { loadSummary, markSummarySeen, type SummaryCard } from '../net/league.ts';
import { ContextButton } from '../ui/index.ts';

export function LeagueSummary({ fetchFn = fetch }: { readonly fetchFn?: typeof fetch }) {
  const { t } = useI18n();
  const [card, setCard] = useState<{ token: string; card: SummaryCard } | null>(null);

  useEffect(() => {
    let live = true;
    void TOKENS.get().then(async (token) => {
      if (token === null) return;
      const c = await loadSummary(ENDPOINT, token, fetchFn);
      if (live && c !== null) setCard({ token, card: c });
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);

  if (card === null) return null;
  const c = card.card;
  return (
    <section
      className="rl-card play-option"
      aria-labelledby="league-summary-h"
      data-testid="league-summary"
    >
      <h2 id="league-summary-h">{t('ui.league.summary.title')}</h2>
      <p>
        {c.place !== null && c.points !== null
          ? t('ui.league.summary.top', { place: String(c.place), points: c.points })
          : t('ui.league.summary.played', { n: String(c.matches) })}
      </p>
      <ContextButton
        onClick={() => {
          markSummarySeen(ENDPOINT, card.token, c.week, fetchFn);
          setCard(null);
        }}
      >
        {t('ui.league.summary.ok')}
      </ContextButton>
    </section>
  );
}
