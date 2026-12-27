/**
 * Retention audit H3: a match that ended without the player (a closed tab, the 30-minute pause) is told once on the
 * hub with the place and the XP it gave, instead of ending in silence (UX v2 §4.3 «підсумок, партія завершена»).
 * Retention audit r2 M4 (З261): up to 30 days, and a match too short for goals and achievements (D243) says so.
 */
import { useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import {
  isAwayResult,
  loadLastResult,
  markResultSeen,
  type ClosedWhy,
  type LastResult,
} from '../net/lastResult.ts';
import { LevelReward } from '../match/LevelReward.tsx';
import { ContextButton } from '../ui/index.ts';

export interface AwayResultProps {
  readonly fetchFn?: typeof fetch;
  /**
   * Scenario audit r2 group 3 H-2: the hub's notice. A change (a «Немає зв'язку» dropped once the server answers
   * again) asks again: a hub that came up without the network asked while nothing could answer.
   */
  readonly recheck?: string | null;
  /** Scenario audit r5 g3 H-1 (З386): a count that grows when «Повернутися в партію» found the match over. */
  readonly again?: number;
  /**
   * Scenario audit r5 g3 L-1 (З389): «Твоя партія ще триває» is on the hub. A result of an earlier match beside it read
   * as «партію завершено» about the match in play; it waits until the card goes.
   */
  readonly hidden?: boolean;
}

export function AwayResult({
  fetchFn = fetch,
  recheck = null,
  again = 0,
  hidden = false,
}: AwayResultProps) {
  const { t } = useI18n();
  const [result, setResult] = useState<LastResult | null>(null);
  /** Backlog C09 (З456): a match of this device that an update stopped, told once instead of a result. */
  const [cancelled, setCancelled] = useState<{ matchId: string; why: ClosedWhy } | null>(null);
  const [asks, setAsks] = useState(0);

  // The network or the page came back: ask again (scenario audit r2 group 3 H-2).
  useEffect(() => {
    const again = (): void => {
      if (document.visibilityState === 'visible') setAsks((n) => n + 1);
    };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, []);

  useEffect(() => {
    let live = true;
    void TOKENS.get()
      .then(async (token) => {
        if (token === null) return;
        let stopped: { matchId: string; why: ClosedWhy } | null = null;
        const r = await loadLastResult(ENDPOINT, token, fetchFn, (matchId, why) => {
          stopped = { matchId, why };
        });
        if (!live) return;
        // The server tells a match closed without a result only when it is newer than the result.
        const closed = stopped as { matchId: string; why: ClosedWhy } | null;
        if (closed !== null && isAwayResult(closed.matchId)) {
          setCancelled(closed);
          return;
        }
        // A match left on purpose gives no XP and is no news. Retention audit r3 M1 (З269): a match a bot played for
        // the player (a closed tab looks like a dead phone) is news, with the reason.
        if (r !== null && (r.xp > 0 || r.byBot) && isAwayResult(r.matchId)) setResult(r);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [fetchFn, recheck, asks, again, hidden]);

  if (hidden) return null;
  if (cancelled !== null)
    return (
      <section
        className="rl-card play-option"
        aria-labelledby="away-result-h"
        data-testid="away-cancelled"
      >
        <h2 id="away-result-h">{t('ui.hub.away.title')}</h2>
        <p>{t(cancelled.why === 'idle' ? 'ui.hub.away.idle' : 'ui.hub.away.cancelled')}</p>
        <ContextButton
          onClick={() => {
            markResultSeen(cancelled.matchId);
            setCancelled(null);
          }}
        >
          {t('ui.hub.away.ok')}
        </ContextButton>
      </section>
    );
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
        {!result.byBot && (
          <>
            {' · '}
            {t('ui.results.xp', { n: result.xp })}
          </>
        )}
      </p>
      {result.byBot && <p className="meta">{t('ui.results.xpZero.byBot')}</p>}
      {result.levelTo !== null && <p>{t('ui.results.levelUp', { n: result.levelTo })}</p>}
      {/* Retention audit r3 L3 (spec §25 З447): what the level opened, before «Зрозуміло» closes the card. */}
      {result.levelTo !== null && <LevelReward level={result.levelTo} />}
      {result.short && <p className="meta">{t('ui.hub.away.short')}</p>}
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
