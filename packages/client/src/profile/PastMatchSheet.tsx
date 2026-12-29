/**
 * Spec §25 З750: the sheet over «Профіль» with one past match. The match and the code that draws it load
 * together; without a connection it says so, and opening it again asks again.
 */
import { useEffect, useState } from 'react';
import type { SkinManifest } from '@rollisle/skins';
import { retryImport } from '../app/retryImport.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { loadPastMatch, type PastMatch } from '../net/pastMatch.ts';
import { loadPackNames } from '../skin/packNames.ts';
import { Banner } from '../ui/index.ts';
import { useBackCloses } from '../ui/overlay/backCloses.ts';
import { SheetOverlay } from '../ui/overlay/index.ts';

type View = typeof import('./PastMatchView.tsx').PastMatchView;

interface Loaded {
  readonly matchId: string;
  /** Null = it did not load. */
  readonly shown: { readonly match: PastMatch; readonly View: View } | null;
}

export interface PastMatchSheetProps {
  /** Null = closed. */
  readonly matchId: string | null;
  readonly title: string;
  /** What the row said besides the title: XP, date and company. */
  readonly lines: readonly string[];
  readonly onClose: () => void;
  readonly load?: (matchId: string) => Promise<PastMatch | null>;
  readonly loadPack?: (roomSkin: string) => Promise<SkinManifest | null>;
}

export function PastMatchSheet({
  matchId,
  title,
  lines,
  onClose,
  load = loadPastMatch,
  loadPack = loadPackNames,
}: PastMatchSheetProps) {
  const { t } = useI18n();
  useBackCloses(onClose, matchId !== null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (matchId === null) return;
    let live = true;
    setLoaded(null);
    void Promise.all([load(matchId), retryImport(() => import('./PastMatchView.tsx'))])
      .then(([match, code]) => (match === null ? null : { match, View: code.PastMatchView }))
      .catch(() => null)
      .then((shown) => {
        if (live) setLoaded({ matchId, shown });
      });
    return () => {
      live = false;
    };
  }, [matchId, load]);
  const shown = loaded?.shown ?? null;
  return (
    <SheetOverlay
      open={matchId !== null}
      onClose={onClose}
      title={title}
      closeLabel={t('ui.common.close')}
      size="tall"
      testId="past-match"
    >
      <p className="meta past-lines">{lines.join(' · ')}</p>
      <div role="status" aria-busy={matchId !== null && loaded === null}>
        {loaded !== null && shown === null && (
          <Banner tone="hint" testId="past-match-failed">
            {t('ui.profile.match.failed')}
          </Banner>
        )}
      </div>
      {shown !== null && (
        <shown.View matchId={loaded?.matchId ?? ''} match={shown.match} loadPack={loadPack} />
      )}
    </SheetOverlay>
  );
}
