/**
 * «Як складалася партія» on the results (spec §25 З640, texts-v1 §4.290): every player's capital by rounds in the
 * match's own colours, and up to three moments that explain the result. The lines carry the player's number at their
 * end and a dark edge, so nobody is told by colour alone. Moving along the chart (a finger, the mouse, the arrow keys:
 * it is a slider) shows everyone's capital in that round.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { playerOfSeat } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import {
  loadStory as loadStoryDefault,
  type Story,
  type StoryGroupId,
  type StorySeat,
} from '../net/story.ts';
import { PlotSlider } from '../ui/forms/index.ts';
import { useSeatColour } from './seatColours.ts';
import { useSeatName } from './seatNames.ts';
import { lastRoundOf, scaleTop, spread, storyMoments, type Moment } from './story.ts';
import './story.css';

/** Waits before each try: the server counts a match within a few seconds of its end. */
export const STORY_TRIES_MS: readonly number[] = [1_000, 3_000, 6_000, 15_000];
/** A shorter match has no story: its lines are level and its moments say nothing new. */
export const MIN_ROUNDS = 3;
/** Round labels under the chart keep this share of its width from each other. */
const TICK_GAP = 14;
/** A line's number needs this share of the chart's height. */
const MARK_GAP = 16;

export interface MatchStoryProps {
  readonly matchId: string;
  readonly you: number;
  readonly cellLabel: (cell: number) => string;
  readonly groupLabel: (group: StoryGroupId) => string;
  readonly load?: (matchId: string) => Promise<Story | null>;
}

function useStory(matchId: string, load: (matchId: string) => Promise<Story | null>): Story | null {
  const [story, setStory] = useState<{ readonly matchId: string; readonly story: Story } | null>(
    null,
  );
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    const next = (i: number): void => {
      const wait = STORY_TRIES_MS[i];
      if (wait === undefined) return;
      timer = window.setTimeout(() => {
        void load(matchId)
          .catch(() => null)
          .then((s) => {
            if (!live) return;
            if (s === null) next(i + 1);
            else setStory({ matchId, story: s });
          });
      }, wait);
    };
    next(0);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [matchId, load]);
  return story?.matchId === matchId ? story.story : null;
}

export function MatchStory({ load = loadStoryDefault, ...props }: MatchStoryProps) {
  const { matchId, ...labels } = props;
  const story = useStory(matchId, load);
  return story === null ? null : <StoryView {...labels} story={story} />;
}

type StoryViewProps = Omit<MatchStoryProps, 'load' | 'matchId'> & { readonly story: Story };

/** The card of a story that is already here (З750: a past match in «Профіль»); nothing for a short match. */
export function StoryView(props: StoryViewProps) {
  const rounds = (props.story.seats[0]?.capital.length ?? 0) - 1;
  return rounds < MIN_ROUNDS ? null : <StoryCard {...props} />;
}

function StoryCard({ story, you, cellLabel, groupLabel }: StoryViewProps) {
  const { t, locale } = useI18n();
  const nick = useSeatName();
  const colourOf = useSeatColour();
  const rounds = (story.seats[0]?.capital.length ?? 1) - 1;
  const [at, setAt] = useState(rounds);
  const amount = (n: number): string => formatAmount(locale, n);
  const top = scaleTop(Math.max(...story.seats.flatMap((s) => s.capital)));
  const x = (round: number): number => (100 * round) / rounds;
  const y = (capital: number): number => 100 - (100 * capital) / top;
  const paint = (seat: number): CSSProperties =>
    ({
      '--pc': `var(--player-${colourOf(seat)})`,
      '--pc-on': `var(--player-${colourOf(seat)}-on)`,
    }) as CSSProperties;
  const byPlace = [...story.seats].sort((a, b) => a.place - b.place);
  // The viewer's line lies over the others.
  const drawn = [...story.seats].sort((a, b) => Number(a.seat === you) - Number(b.seat === you));
  const path = (s: StorySeat): string =>
    s.capital
      .slice(0, lastRoundOf(s) + 1)
      .map((c, r) => `${x(r)},${y(c)}`)
      .join(' ');
  const played = drawn.filter((s) => lastRoundOf(s) === rounds);
  const ends = spread(
    played.map((s) => y(s.capital[rounds] ?? 0)),
    MARK_GAP,
  );
  const markTop = (s: StorySeat): number => {
    const i = played.indexOf(s);
    return i < 0 ? y(s.capital[lastRoundOf(s)] ?? 0) : (ends[i] ?? 0);
  };
  const moments = storyMoments(story, you);
  const ticks: number[] = [0, rounds];
  for (const m of moments)
    if (ticks.every((r) => Math.abs(x(r) - x(m.round)) >= TICK_GAP)) ticks.push(m.round);
  const roundName = at === 0 ? t('ui.story.start') : t('ui.plan.round', { round: String(at) });
  const text = (m: Moment): string => {
    switch (m.kind) {
      case 'lead':
        return m.seat === you
          ? t('ui.story.lead.you')
          : t('ui.story.lead.other', { nick: nick(m.seat) });
      case 'group': {
        const what = { group: groupLabel(m.group), amount: amount(m.amount) };
        return m.seat === you
          ? t('ui.story.group.you', what)
          : t('ui.story.group.other', { ...what, nick: nick(m.seat) });
      }
      case 'paid':
      case 'got':
        return t(`ui.story.${m.kind}`, {
          amount: amount(m.amount),
          cell: cellLabel(m.cell),
          nick: nick(m.seat),
        });
      default:
        return t(`ui.story.${m.kind}`);
    }
  };
  return (
    <section className="story" data-testid="results-story" aria-labelledby="story-title">
      <h3 id="story-title" className="story-title">
        {t('ui.story.title')}
      </h3>
      {moments.length > 0 && (
        <ol className="story-moments" data-testid="story-moments">
          {moments.map((m) => (
            <li key={m.kind}>
              <b>{t('ui.plan.round', { round: String(m.round) })}</b> {text(m)}
            </li>
          ))}
        </ol>
      )}
      <div className="story-chart">
        <span className="story-top" aria-hidden="true">
          {amount(top)}
        </span>
        <div className="story-plot">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {[0, 50, 100].map((v) => (
              <line key={v} className="grid" x1="0" x2="100" y1={v} y2={v} />
            ))}
            {moments.map((m) => (
              <line
                key={m.kind}
                className="moment"
                x1={x(m.round)}
                x2={x(m.round)}
                y1="0"
                y2="100"
              />
            ))}
            {drawn.map((s) => (
              <g key={s.seat} className={s.seat === you ? 'me' : undefined} style={paint(s.seat)}>
                <polyline className="edge" points={path(s)} />
                <polyline className="line" points={path(s)} data-testid="story-line" />
              </g>
            ))}
            {at < rounds && <line className="at" x1={x(at)} x2={x(at)} y1="0" y2="100" />}
          </svg>
          {drawn.map((s) => (
            <span
              key={s.seat}
              className="story-mark on-line"
              aria-hidden="true"
              style={{ ...paint(s.seat), left: `${x(lastRoundOf(s))}%`, top: `${markTop(s)}%` }}
            >
              {playerOfSeat(s.seat)}
            </span>
          ))}
          <PlotSlider
            value={at}
            max={rounds}
            onChange={setAt}
            label={t('ui.story.slider')}
            valueText={`${roundName}: ${byPlace
              .map((s) => `${nick(s.seat)} ${amount(s.capital[at] ?? 0)}`)
              .join(', ')}`}
            testId="story-slider"
          />
        </div>
        <div className="story-ticks" aria-hidden="true">
          {ticks.map((r) => (
            <span key={r} style={{ left: `${x(r)}%` }}>
              {r}
            </span>
          ))}
        </div>
      </div>
      <p className="story-at" data-testid="story-at">
        {t('ui.story.capitalAt', { when: roundName })}
      </p>
      <ul className="story-legend" data-testid="story-legend">
        {byPlace.map((s) => (
          <li key={s.seat} className={s.seat === you ? 'me' : undefined}>
            <span className="story-mark" aria-hidden="true" style={paint(s.seat)}>
              {playerOfSeat(s.seat)}
            </span>
            <span className="nick">{s.seat === you ? t('ui.hud.you') : nick(s.seat)}</span>
            <span className="num">{amount(s.capital[at] ?? 0)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
