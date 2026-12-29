/**
 * Spec §25 З750: a past match as its results showed it: the places, then «Як складалася партія» (З640) where the match
 * has it, then the advice (З970). Loaded when the player opens a match (PastMatchSheet.tsx): the chart is not the profile's to carry.
 */
import { useEffect, useMemo, useState } from 'react';
import { MatchAdvice } from '../advice/MatchAdvice.tsx';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { SkinManifest } from '@rollisle/skins';
import { skinCellName, skinGroupName } from '../match/buyCard.ts';
import { StoryView } from '../match/MatchStory.tsx';
import { SeatColoursProvider, seatColours } from '../match/seatColours.ts';
import { SeatNamesProvider } from '../match/seatNames.ts';
import type { PastMatch } from '../net/pastMatch.ts';
import type { StoryGroupId } from '../net/story.ts';
import { pastNick } from './pastNick.ts';
import { WatchMatch, type LoadReplay } from './WatchMatch.tsx';

export interface PastMatchViewProps {
  readonly matchId: string;
  readonly match: PastMatch;
  readonly loadPack: (roomSkin: string) => Promise<SkinManifest | null>;
  readonly loadReplay?: LoadReplay | undefined;
}

/** The story waits this long for the names of its field, then shows cells by number until they come. */
export const PACK_WAIT_MS = 5000;

/** The pack of the match's field: undefined while the story waits for it, null when it did not come. */
function usePack(
  skin: string,
  load: PastMatchViewProps['loadPack'],
): SkinManifest | null | undefined {
  const [pack, setPack] = useState<SkinManifest | null>();
  useEffect(() => {
    let live = true;
    const late = window.setTimeout(() => setPack((p) => p ?? null), PACK_WAIT_MS);
    void load(skin)
      .catch(() => null)
      .then((p) => {
        if (live) setPack(p);
      });
    return () => {
      live = false;
      window.clearTimeout(late);
    };
  }, [skin, load]);
  return pack;
}

export function PastMatchView({ matchId, match, loadPack, loadReplay }: PastMatchViewProps) {
  const { t, locale } = useI18n();
  const pack = usePack(match.skin, loadPack);
  const nick = pastNick(match, t);
  // З751: the colours of the match, for the story and the replay; by seat when the match has no slots (an older one).
  const colours = useMemo(
    () => seatColours(match.seats.length, match.slots ?? []),
    [match.seats.length, match.slots],
  );
  const capital = (seat: number): number | undefined =>
    match.story?.seats.find((s) => s.seat === seat)?.capital.at(-1);
  const labels = {
    cellLabel: (cell: number): string =>
      skinCellName(pack ?? null, cell, locale) ?? (cell === 0 ? t('term.start') : String(cell)),
    groupLabel: (g: StoryGroupId): string => skinGroupName(pack ?? null, g, locale) ?? g,
  };
  return (
    <SeatColoursProvider value={colours}>
      <SeatNamesProvider value={nick}>
        <section className="past-match" aria-labelledby="past-seats-h">
          <h3 id="past-seats-h" className="profile-sec">
            {t('ui.profile.match.seats')}
          </h3>
          <ul className="past-seats" data-testid="past-seats">
            {match.seats.map((s) => {
              const sum = capital(s.seat);
              return (
                <li key={s.seat} className={s.who === 'you' ? 'me' : undefined}>
                  <span className="meta">{t('ui.results.leader', { place: String(s.place) })}</span>
                  <span className="nick">{nick(s.seat)}</span>
                  {sum !== undefined && <span className="num">{formatAmount(locale, sum)}</span>}
                </li>
              );
            })}
          </ul>
          <WatchMatch matchId={matchId} match={match} load={loadReplay} />
        </section>
        {match.story !== null && pack !== undefined && (
          <StoryView
            story={match.story}
            you={match.seats.find((s) => s.who === 'you')?.seat ?? 0}
            {...labels}
          />
        )}
        {match.replay === 'ready' && pack !== undefined && (
          <MatchAdvice matchId={matchId} load={loadReplay} {...labels} />
        )}
      </SeatNamesProvider>
    </SeatColoursProvider>
  );
}
