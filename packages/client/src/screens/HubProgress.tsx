/**
 * Retention audit M1: the hub looked the same on day 1, 2 and 7. Under the wordmark one line now says where the
 * player stands, «Рів. 3 · Цілі тижня 1 / 3», and opens «Профіль». Nothing before the first counted match (level 1,
 * no XP), nothing without a session or an answer. Read on load and whenever the page shows again (a new week).
 */
import { useCallback, useEffect, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { loadGoals } from '../net/goals.ts';
import { loadProgressTotal } from '../net/progress.ts';
import { Button } from '../ui/index.ts';

interface Line {
  readonly level: number;
  readonly done: number;
  readonly total: number;
}

export function HubProgress({
  onOpen,
  fetchFn = fetch,
}: {
  readonly onOpen: () => void;
  readonly fetchFn?: typeof fetch;
}) {
  const { t } = useI18n();
  const [line, setLine] = useState<Line | null>(null);

  const load = useCallback(async (): Promise<Line | null> => {
    const token = await TOKENS.get();
    if (token === null) return null;
    const [progress, goals] = await Promise.all([
      loadProgressTotal(ENDPOINT, token, fetchFn),
      loadGoals(ENDPOINT, token, fetchFn),
    ]);
    if (progress === null || progress.xpTotal === 0) return null;
    const list = goals?.goals ?? [];
    return {
      level: progress.view.level,
      done: list.filter((g) => g.done).length,
      total: list.length,
    };
  }, [fetchFn]);

  useEffect(() => {
    let live = true;
    // The newest read wins: an older answer that comes late does not overwrite it.
    let seq = 0;
    const read = (): void => {
      if (document.visibilityState !== 'visible') return;
      const mine = ++seq;
      void load().then((l) => {
        if (live && mine === seq) setLine(l);
      });
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', read);
    };
  }, [load]);

  if (line === null) return null;
  return (
    <Button variant="text" className="hub-progress" data-testid="hub-progress" onClick={onOpen}>
      {t('ui.profile.level', { n: line.level })}
      {line.total > 0 && (
        <>
          {' · '}
          {t('ui.goals.title')}{' '}
          {t('ui.goals.progress', { progress: line.done, target: line.total })}
        </>
      )}
    </Button>
  );
}
