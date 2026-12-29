/**
 * Spec §25 З790: «Переглянути партію» in the sheet of a past match, or why it cannot be watched. The match by turns
 * and the board that shows it load on the tap.
 */
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { retryImport } from '../app/retryImport.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { loadReplay, type NoReplay, type Replay } from '../net/matchReplay.ts';
import type { PastMatch } from '../net/pastMatch.ts';
import type { ReplayScreenProps } from '../replay/ReplayScreen.tsx';
import { Banner, Button } from '../ui/index.ts';

export type LoadReplay = (matchId: string) => Promise<Replay | NoReplay>;

interface Open {
  readonly replay: Replay;
  readonly Screen: ComponentType<ReplayScreenProps>;
}

export function WatchMatch({
  matchId,
  match,
  load = loadReplay,
}: {
  readonly matchId: string;
  readonly match: PastMatch;
  readonly load?: LoadReplay | undefined;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const [why, setWhy] = useState<NoReplay | null>(match.replay === 'ready' ? null : match.replay);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  if (match.replay === null) return null;
  const watch = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setWhy(null);
    const [replay, code] = await Promise.all([
      load(matchId),
      retryImport(() => import('../replay/ReplayScreen.tsx')),
    ]).catch((): [NoReplay, null] => ['failed', null]);
    if (!live.current) return;
    setBusy(false);
    if (typeof replay === 'string') setWhy(replay);
    else if (code !== null) setOpen({ replay, Screen: code.ReplayScreen });
  };
  return (
    <div className="watch-match">
      {(why === null || why === 'failed') && (
        <Button
          variant="primary"
          aria-haspopup="dialog"
          aria-busy={busy || undefined}
          onClick={() => void watch()}
          data-testid="watch-match"
        >
          {t('ui.replay.open')}
        </Button>
      )}
      <div role="status">
        {why !== null && (
          <Banner tone="hint" testId="watch-match-why">
            {t(`ui.replay.${why}`)}
          </Banner>
        )}
      </div>
      {open !== null && (
        <open.Screen match={match} replay={open.replay} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
