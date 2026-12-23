/**
 * Network audit r1 H3: «Твоя партія ще триває» on the hub when this session still holds a seat in a match in play
 * (a closed tab, a restarted browser, another device). Asked on load and whenever the page shows again.
 */
import { useCallback, useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { fetchMyMatch } from '../net/myMatch.ts';
import { Button } from '../ui/index.ts';

export interface ReturnBannerProps {
  /** Rejoins the match by its id; the room knows the seat by session. */
  readonly onReturn: (matchId: string) => void;
  readonly busy: boolean;
  readonly fetchFn?: typeof fetch;
}

export function ReturnBanner({ onReturn, busy, fetchFn = fetch }: ReturnBannerProps) {
  const { t } = useI18n();
  const [matchId, setMatchId] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    if (document.visibilityState !== 'visible') return;
    // A device with no session has no seat anywhere.
    const token = await TOKENS.get();
    setMatchId(token === null ? null : await fetchMyMatch(ENDPOINT, token, fetchFn));
  }, [fetchFn]);

  useEffect(() => {
    void load();
    const onShow = (): void => void load();
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [load]);

  if (matchId === null) return null;
  return (
    <section className="rl-card inbox" data-testid="return-match" aria-live="polite">
      <p>{t('ui.hub.returnText')}</p>
      <div className="card-actions">
        <Button
          variant="primary"
          aria-disabled={busy}
          onClick={() => {
            if (!busy) onReturn(matchId);
          }}
        >
          {t('ui.hub.returnGo')}
        </Button>
      </div>
    </section>
  );
}
