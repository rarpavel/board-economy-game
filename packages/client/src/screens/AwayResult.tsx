/**
 * Retention audit H3: a match that ended without the player (a closed tab, the 30-minute pause) is told once on the
 * hub with the place and the XP it gave, instead of ending in silence (UX v2 §4.3 «підсумок, партія завершена»).
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import {
  isAwayResult,
  loadLastResult,
  markResultSeen,
  type LastResult,
} from '../net/lastResult.ts';
import { ContextButton } from '../ui/index.ts';

export function AwayResult({
  fetchFn = fetch,
  onShown,
}: {
  readonly fetchFn?: typeof fetch;
  /** Clarity audit r2 menus H2: the hub drops its «кімнати вже немає» notice while this card tells the end. */
  readonly onShown?: (shown: boolean) => void;
}) {
  const { t } = useI18n();
  const [result, setResult] = useState<LastResult | null>(null);
  const shown = result !== null;
  useEffect(() => {
    onShown?.(shown);
  }, [shown, onShown]);

  useEffect(() => {
    let live = true;
    void TOKENS.get().then(async (token) => {
      if (token === null) return;
      const r = await loadLastResult(ENDPOINT, token, fetchFn);
      // A match left on purpose gives no XP and is no news.
      if (live && r !== null && r.xp > 0 && isAwayResult(r.matchId)) setResult(r);
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);

  if (result === null) return null;
  return (
    <section
      className="rl-card play-option"
      aria-labelledby="away-result-h"
      data-testid="away-result"
    >
      <h2 id="away-result-h">{t('ui.hub.away.title')}</h2>
      <p>
        {result.place === 1
          ? t('ui.results.won')
          : t('ui.results.placeTitle', { place: result.place })}
        {' · '}
        {t('ui.results.xp', { n: result.xp })}
      </p>
      {result.levelTo !== null && <p>{t('ui.results.levelUp', { n: result.levelTo })}</p>}
      <ContextButton
        onClick={() => {
          markResultSeen(result.matchId);
          setResult(null);
        }}
      >
        {t('ui.hub.away.ok')}
      </ContextButton>
    </section>
  );
}
