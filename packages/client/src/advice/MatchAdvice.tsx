/**
 * Spec §25 З970: «Поради після партії» on the results and on a past match. Nothing is loaded or counted before the tap:
 * then the replay comes from the server, and the expert bot (AdviceList.tsx, a file of its own) goes through it here.
 */
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { retryImport } from '../app/retryImport.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { loadReplay, type NoReplay, type Replay } from '../net/matchReplay.ts';
import type { StoryGroupId } from '../net/story.ts';
import { Banner, Button } from '../ui/index.ts';
import type { AdviceListProps } from './AdviceList.tsx';
import './advice.css';

export interface MatchAdviceProps {
  readonly matchId: string;
  readonly cellLabel: (cell: number) => string;
  readonly groupLabel: (group: StoryGroupId) => string;
  readonly load?: ((matchId: string) => Promise<Replay | NoReplay>) | undefined;
}

type Shown =
  | { readonly at: 'closed' | 'busy' }
  | { readonly at: 'none'; readonly why: NoReplay }
  | {
      readonly at: 'open';
      readonly advice: AdviceListProps['advice'];
      readonly List: ComponentType<AdviceListProps>;
    };

export function MatchAdvice({ matchId, load = loadReplay, ...labels }: MatchAdviceProps) {
  const { t } = useI18n();
  const [shown, setShown] = useState<Shown>({ at: 'closed' });
  const live = useRef(true);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const ask = async (): Promise<void> => {
    if (shown.at === 'busy') return;
    setShown({ at: 'busy' });
    const next = await Promise.all([load(matchId), retryImport(() => import('./AdviceList.tsx'))])
      .then(async ([replay, code]): Promise<Shown> => {
        if (typeof replay === 'string') return { at: 'none', why: replay };
        const advice = await code.adviceOf(replay, () => live.current);
        return { at: 'open', advice, List: code.AdviceList };
      })
      .catch((): Shown => ({ at: 'none', why: 'failed' }));
    if (!live.current) return;
    // The button goes away with the answer; the focus stays on the card.
    if (next.at !== 'none' || next.why !== 'failed') title.current?.focus();
    setShown(next);
  };
  const why = shown.at === 'none' ? shown.why : null;
  return (
    <section className="advice" data-testid="match-advice" aria-labelledby="advice-title">
      <h3 id="advice-title" className="story-title" ref={title} tabIndex={-1}>
        {t('ui.advice.title')}
      </h3>
      {shown.at !== 'open' && (why === null || why === 'failed') && (
        <Button
          aria-busy={shown.at === 'busy' || undefined}
          onClick={() => void ask()}
          data-testid="advice-open"
        >
          {t(shown.at === 'busy' ? 'ui.advice.busy' : 'ui.advice.open')}
        </Button>
      )}
      <div role="status">
        {why !== null && (
          <Banner tone="hint" testId="advice-why">
            {t(why === 'failed' ? 'ui.advice.failed' : `ui.replay.${why}`)}
          </Banner>
        )}
        {shown.at === 'open' && <shown.List advice={shown.advice} {...labels} />}
      </div>
    </section>
  );
}
