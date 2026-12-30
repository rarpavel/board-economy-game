/**
 * Results (ux-spec-v2 §6.10, #56): places by capital with its parts and the gap to the leader, «Реванш» with the
 * count «2 з 3 готові · 0:14» (#93 decision 4, C19), and the way back to the hub. The capital counts up component
 * by component (#88, C15); in «Без анімацій» this is the table the final animation ends on, shown at once.
 * UI redesign S6 (plan C6, texts-v1 §4.72): the moment of the win over the dimmed scene: the place large, the podium of
 * the first three, the viewer's capital in tiles, then the details table and the actions; the place has no gender.
 */
import { usePageEdge } from '../app/pageEdge.ts';
import { CardSeen } from '../analytics/CardSeen.tsx';
import type { Config, State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from './seatNames.ts';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Appearance, ServerMessage } from '@rollisle/protocol';
import { WornTitle } from '../profile/Worn.tsx';
import { audio } from '../audio/engine.ts';
import { resultCue } from '../audio/cues.ts';
import { useCountUp } from '../motion/countUp.ts';
import type { MotionMode } from '../motion/timing.ts';
import { clockText, lossTip, ownsWholeGroup, resultRows } from './results.ts';
import { recordMatchEnd } from '../onboarding/remind.ts';
import { forkSeen } from '../onboarding/Fork.tsx';
import { deviceStorage } from '../app/storage.ts';
import type { WhyLines } from './why.ts';
import type { LeagueSkipWhy, MatchRewardsMsg } from '../net/session.ts';
import { Button } from '../ui/index.ts';
import { Money } from '../ui/hud/index.ts';
import { SeatPortrait } from './SeatPortrait.tsx';
import { Icon } from '../ui/icon/index.ts';
import {
  loadRewards as loadRewardsDefault,
  useMatchRewards,
  type RewardsLoader,
} from './rewards.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { uk } from '../i18n/uk.ts';
import { WinScene } from './WinScene.tsx';
import { ShareResult, type ShareResultProps } from './ShareResult.tsx';
import type { GoalsView } from '../net/goals.ts';
import { LevelReward, type Wear } from './LevelReward.tsx';
import { useMotionSettings } from '../motion/settings.ts';
import { ReportProblem } from '../settings/ReportProblem.tsx';
import './results.css';

/** «Перша гра» results (#95 decision 7, D67, D68). */
export interface FirstGameResults {
  /** «Зіграти з друзями»: the hub with «З друзями» as the last choice. */
  readonly onFriends: () => void;
  /** «Нова гра» after a bankruptcy: another solo match of the same shape. */
  readonly onNewGame: () => void;
  /** «Чому так сталося» lines, shown only to a bankrupt player; null without a debt snapshot (a reload). */
  readonly why: WhyLines | null;
  /** A cell's name for the biggest payment line. */
  readonly cellLabel: (cell: number) => string;
}

export interface ResultsProps {
  /** D158, scenario audit r2 group 2 M-3: seats left with «Вийти»: ranked last. */
  readonly left?: ReadonlySet<number>;
  readonly state: State;
  readonly config: Config;
  readonly you: number | null;
  readonly onLeave: () => void;
  /** Starts the frame source the count-up runs on (the board ticker). */
  readonly wake?: () => boolean;
  readonly mode?: MotionMode;
  /** The newest rematch count; null until the first vote. */
  readonly rematch?: Extract<ServerMessage, { type: 'rematch' }> | null;
  /**
   * Scenario audit r1 group 2 C1: the other people who could still vote (connected, not bots), so the count names who
   * the rematch waits for; absent = no names.
   */
  readonly voters?: readonly number[];
  /**
   * Network audit r2 N5: the rematch could not be made; a new object each time. `again` = the vote is open again and
   * «Реванш» is free; false = the last try, the button stays off.
   */
  readonly rematchFailed?: { readonly again: boolean } | null;
  /** З461: until when (ms since the epoch) «Реванш» can be pressed, when this client saw the match end; null = unknown. */
  readonly rematchOpenUntil?: number | null;
  /** З466: friends who accepted «Реванш разом» and join the rematch, by nick (null = not known). */
  readonly rematchGuests?: readonly (string | null)[];
  /** Sends the vote; without it (spectators, tests) there is no «Реванш». */
  readonly onRematch?: () => void;
  /** «Нова гра» once the results room has closed after a solo match (round-5 audit ui-4 L7). */
  readonly onPlayAgain?: () => void;
  readonly firstGame?: FirstGameResults | null;
  /** Issue 110 decision 9: «Додати в друзі», «Заблокувати», «Поскаржитися» of a seat the room named; null otherwise. */
  readonly person?: (seat: number) => ReactNode;
  /** «Реванш разом» (D19): a link that seats a friend in the rematch; without it there is no button. */
  readonly onRematchTogether?: () => void;
  /** Issue 120 decision 3: the push card after a match with a friend, under the players. */
  readonly aside?: ReactNode;
  /** Issue 115 decision 7: this seat's league points («Ліга: +N»); null or absent = no line. */
  readonly league?: number | null;
  /** З7: why the match did not count for this seat's league (another human played it); null = no line. */
  readonly leagueSkip?: LeagueSkipWhy | null;
  /** g6 G3-H1: what the match gave, from the room (XP, a new level, achievements); null until it says. */
  readonly matchRewards?: MatchRewardsMsg | null;
  /** З910: the field achievements it unlocked, from their own room message. */
  readonly fieldRewards?: readonly string[];
  /** Retention audit r3 M1 (З269): the room says the match gave no XP because a bot played over half of the turns. */
  readonly xpZero?: 'byBot' | null;
  /** Retention audit H4: puts a level reward on from the results (tests pass a fake). */
  readonly wear?: Wear;
  /** D9: the money the viewer's role gave it («Роль: +N»); null or absent = no line. */
  readonly roleGain?: number | null;
  /** Issue 112 decision 5: what each seat wears; the title shows under the player in its row. */
  readonly appearance?: ReadonlyMap<number, Appearance>;
  /** The match clock at the end («Партію завершено · 40:00»); without it the kicker says «Підсумки». */
  readonly clockMs?: number | null;
  /** Plan G5: the scene behind the podium; by default confetti for the viewer's first place (not in reduced motion or economy). */
  readonly scene?: ReactNode;
  /** Reads level, XP and weekly goals for the viewer; the server's by default (tests pass a stub). */
  readonly loadRewards?: RewardsLoader;
  /**
   * Retention audit r3 L7 (spec §25 З443): asks, once the rewards came, whether this match's XP was the ×0.6 of the
   * 4th or later bots-only match of the day; absent when the match had another person.
   */
  readonly xpCut?: () => Promise<boolean>;
  /**
   * Retention audit r2 M3: a newcomer sat in this room, so «Навчальний темп» may have given full XP under 40 minutes
   * (D243); the short-match XP line stays hidden.
   */
  readonly newcomerRoom?: boolean;
  /** Scenario audit r2 G6-M1: the weekly goals read while the match ran, to find the goal it moved. */
  readonly goalsBefore?: GoalsView | null;
  /** З640: «Як складалася партія», under the viewer's capital. */
  readonly story?: ReactNode;
  /** З590: «Поділитися» with a picture of the player's own result; without it (tests) there is no button. */
  readonly share?: Pick<ShareResultProps, 'skin' | 'look' | 'say'>;
}

/**
 * G5 (game-feel H4): the sequence is ≤ 3.5 s and its CSS delays are written for «Звичайні»; «Швидкі» runs UI motion at
 * ×0.6 (rule 4). The sound starts with the place's pop (200 ms); without motion it plays at once.
 */
const SEQUENCE_K: Readonly<Record<MotionMode, number>> = {
  normal: 1,
  fast: 0.6,
  reduced: 1,
  none: 1,
};
const POP_AT_MS = 200;

/** Podium columns left to right: second, first, third (the winner in the middle). */
const PODIUM_ORDER: Readonly<Record<number, number>> = { 1: 2, 2: 1, 3: 3 };

/** D243: the match clock that gives full XP (server meta/xp.ts FULL_CLOCK_MS). */
const FULL_XP_CLOCK_MS = 40 * 60_000;

/** Whole seconds left until `deadline` (ms since the epoch). */
function useSecondsUntil(deadline: number | null): number | null {
  const [sec, setSec] = useState<number | null>(null);
  useEffect(() => {
    if (deadline === null) {
      setSec(null);
      return;
    }
    const tick = (): void => setSec(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [deadline]);
  return sec;
}

/** Whole seconds left of the rematch window, counted from when the count arrived. */
function useSecondsLeft(msLeft: number | null): number | null {
  return useSecondsUntil(useMemo(() => (msLeft === null ? null : Date.now() + msLeft), [msLeft]));
}

/**
 * Elements that stay live while the results layer covers the match: kept overlay layers (the match's toast stack with
 * «Посилання скопійовано» after «Реванш разом») and any other status line marked as the toast.
 */
const LIVE_OUTSIDE = '[data-rl-keep], [data-testid="toast"]';

/**
 * The results layer covers the whole match, so the rest of the page goes `inert` while it is shown: Tab and the screen
 * reader stay on what can be seen (WCAG 2.4.11). Only branches holding the layer or a live element are walked into;
 * an `inert` set by someone else is left alone. A modal opened later (its own layer at the end of <body>) is not touched.
 */
function useInertOutside(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const layer = ref.current;
    if (layer === null) return;
    const keep = [layer, ...document.querySelectorAll(LIVE_OUTSIDE)];
    const marked: Element[] = [];
    const walk = (parent: Element): void => {
      for (const child of Array.from(parent.children)) {
        if (keep.includes(child)) continue;
        if (keep.some((k) => child.contains(k))) walk(child);
        else if (!child.hasAttribute('inert')) {
          child.setAttribute('inert', '');
          marked.push(child);
        }
      }
    };
    walk(document.body);
    return () => {
      for (const el of marked) el.removeAttribute('inert');
    };
  }, [ref]);
}

const NO_FRAMES = (): boolean => false;
/** How long a vote waits for the room's count before the button frees again. */
const VOTE_ANSWER_MS = 3000;

export function Results({
  state,
  config,
  you,
  onLeave,
  wake = NO_FRAMES,
  mode = 'normal',
  rematch = null,
  rematchFailed = null,
  rematchOpenUntil = null,
  rematchGuests = [],
  voters = [],
  onRematch,
  onPlayAgain,
  firstGame = null,
  person,
  onRematchTogether,
  aside,
  league = null,
  leagueSkip = null,
  xpZero = null,
  matchRewards = null,
  fieldRewards = [],
  wear,
  roleGain = null,
  appearance,
  clockMs = null,
  newcomerRoom = false,
  scene,
  loadRewards = loadRewardsDefault,
  xpCut,
  goalsBefore = null,
  share,
  story,
  left,
}: ResultsProps) {
  // The top of `.results` (results.css), nearly opaque.
  usePageEdge('var(--espresso)', 'layer');
  const { t, locale } = useI18n();
  const amount = (n: number): string => formatAmount(locale, n);
  const rows = resultRows(state, config, left);
  const cards = rows
    .filter((r) => r.seat !== you)
    .map((r) => ({ seat: r.seat, card: person?.(r.seat) ?? null }))
    .filter((c) => c.card !== null);
  const place = rows.find((r) => r.seat === you)?.place ?? null;
  const bankrupt = state.seats.some((s) => s.seat === you && s.status === 'bankrupt');
  const moving = mode === 'normal' || mode === 'fast';
  // G5: a tap outside a button or a key ends the sequence at once, the count-up included (buttons work once seen, З712).
  const [skipped, setSkipped] = useState(false);
  useEffect(() => {
    // Once per results screen: first place wins, any other place loses; spectators hear nothing.
    const cue = resultCue(place);
    let sound: number | undefined;
    if (cue !== null) {
      // G5: the sound starts with the place's pop; without motion it plays at once.
      if (moving) sound = window.setTimeout(() => audio().play(cue), POP_AT_MS * SEQUENCE_K[mode]);
      else audio().play(cue);
    }
    // #94 «Нагадаємо»: a player's finished match restarts the 14-day count.
    if (place !== null) recordMatchEnd(deviceStorage(), Date.now());
    // Retention audit M4: any finished match answers «Вперше в такій грі?», also one played in a friend's room.
    if (place !== null) forkSeen(deviceStorage());
    return () => window.clearTimeout(sound);
    // Once per place: a motion setting changed while the screen is open does not replay the sound.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [place]);
  const [voted, setVoted] = useState(false);
  const counted = you !== null && rematch !== null && rematch.ready.some((seat) => seat === you);
  // A vote the room did not count (refused, or the socket was gone) frees the button again.
  useEffect(() => {
    if (!voted || counted) return;
    const id = window.setTimeout(() => setVoted(false), VOTE_ANSWER_MS);
    return () => window.clearTimeout(id);
  }, [voted, counted]);
  useEffect(() => {
    if (rematchFailed?.again === true) setVoted(false);
  }, [rematchFailed]);
  // Sound audit r2 M2 (D399): another player's vote for the rematch is heard, like a friend coming into the room.
  const othersReady = rematch === null ? 0 : rematch.ready.filter((seat) => seat !== you).length;
  const heardReady = useRef(0);
  useEffect(() => {
    if (othersReady > heardReady.current) audio().play('sfx.island.join');
    heardReady.current = othersReady;
  }, [othersReady]);
  const sec = useSecondsLeft(rematch?.msLeft ?? null);
  /** З461: how long «Реванш» is still open, shown before the first vote. */
  const openSec = useSecondsUntil(rematch === null ? rematchOpenUntil : null);
  const ready = voted || counted;
  /** The vote stands: the button says so instead of looking switched off. */
  const joined = ready && rematchFailed?.again !== false;
  const closed = sec === 0 || rematchFailed?.again === false;
  // C1: the window ended with others ready and the viewer not: they went on without the viewer, say so.
  const missed = closed && you !== null && !ready && rematch !== null && rematch.ready.length > 0;
  const waitingFor =
    rematch === null ? [] : voters.filter((s) => s !== you && !rematch.ready.some((r) => r === s));
  const shown = useCountUp(
    rows.map((r) => [r.capital.cash, r.capital.holdings, r.capital.levels, r.capital.pass]),
    skipped ? 'none' : mode,
    wake,
  );
  const mine = rows.findIndex((r) => r.seat === you);
  // З1092: a seat that left is last whatever its bot earned, so its line says why a larger capital stands lower.
  const leftNote = (seat: number): string =>
    left?.has(seat) === true ? ` · ${t('ui.hud.left')}` : '';
  const me = rows[mine];
  const tip = lossTip(me, me !== undefined && ownsWholeGroup(state, config, me.seat));
  const [myCash = 0, myHoldings = 0, myLevels = 0, myPass = 0] = shown[mine] ?? [];
  const heading =
    place === null
      ? t('ui.results.title')
      : place === 1
        ? t('ui.results.won')
        : t('ui.results.placeTitle', { place });
  const nick = useSeatName();
  const layer = useRef<HTMLElement | null>(null);
  const { economy } = useMotionSettings();
  const skip = (): void => setSkipped(true);
  // З712: a press on a button must not skip: the page would move under the finger and the tap would miss the button.
  const skipOnPress = (e: PointerEvent<HTMLElement>): void => {
    if ((e.target as Element).closest('button, a, input, select, summary') === null) skip();
  };
  const winScene =
    scene ?? (place === 1 && moving && !economy && !skipped ? <WinScene /> : undefined);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  useInertOutside(layer);
  const rewards = useMatchRewards(you !== null, loadRewards, goalsBefore);
  /** 0 = not known (no progress read and no new level from the room). */
  const level = Math.max(rewards?.progress.level ?? 0, matchRewards?.level ?? 0);
  const gained = matchRewards?.xp ?? rewards?.gained ?? 0;
  // An id this client has no text for (a newer server's) is left out.
  const unlocked = [...(matchRewards?.unlocked ?? []), ...fieldRewards].filter(
    (id) => `meta.ach.${id}.name` in uk,
  );
  const levelUp = matchRewards !== null && matchRewards.level !== null;
  /** null while the answer is pending (the clock line waits for it, so it never swaps for the bots line). */
  const [botsCut, setBotsCut] = useState<boolean | null>(null);
  const rewarded = matchRewards !== null;
  /** З468: how long the results were up when the new level came, so a late one does not wait its turn again. */
  const [openedAt] = useState(() => performance.now());
  const since = useMemo(
    () => (levelUp ? Math.round(performance.now() - openedAt) : 0),
    [levelUp, openedAt],
  );
  useEffect(() => {
    if (!rewarded || xpCut === undefined) return;
    let live = true;
    void xpCut().then(
      (cut) => live && setBotsCut(cut),
      () => live && setBotsCut(false),
    );
    return () => {
      live = false;
    };
  }, [rewarded, xpCut]);
  const tipLine = tip !== null && !(firstGame !== null && bankrupt && firstGame.why !== null) && (
    <p className="meta results-tip" data-testid="results-tip">
      {t(`ui.why.tip.${tip}`, { 'rules.groupRentMult': config.groupRentMultiplier })}
    </p>
  );
  // The layer opens over whatever had focus; focus starts on its heading.
  useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);
  return (
    <section
      ref={layer}
      className="results"
      data-testid="results"
      aria-labelledby="results-title"
      data-sequence={moving && !skipped ? 'on' : undefined}
      style={{ '--seq-k': SEQUENCE_K[mode] } as CSSProperties}
      onPointerDown={skipOnPress}
      onKeyDown={skip}
    >
      <div className="results-stage" data-testid="results-stage">
        {winScene !== undefined && (
          <div className="results-scene" aria-hidden="true">
            {winScene}
          </div>
        )}
        {(clockMs !== null || you !== null) && (
          <p className="results-kicker">
            {clockMs === null
              ? t('ui.results.title')
              : t('ui.results.finished', { clock: clockText(clockMs) })}
          </p>
        )}
        <h2
          id="results-title"
          ref={headingRef}
          tabIndex={-1}
          className="results-heading"
          data-testid="results-heading"
        >
          {heading}
        </h2>
        {me !== undefined && me.gap > 0 && (
          <p className="results-gap" data-testid="results-gap">
            {t('ui.results.gap', { amount: amount(me.gap) })}
          </p>
        )}
        <ol className="results-podium" data-testid="results-podium">
          {rows.slice(0, 3).map((r, i) => {
            const [cash = 0, holdings = 0, levels = 0, pass = 0] = shown[i] ?? [];
            const total = cash + holdings + levels + pass;
            return (
              <li
                key={r.seat}
                className={`results-pod${r.place === 1 ? ' first' : ''}${r.seat === you ? ' me' : ''}`}
                style={{ order: PODIUM_ORDER[r.place] ?? r.place }}
                data-testid="podium-place"
                data-place={r.place}
                aria-current={r.seat === you ? 'true' : undefined}
              >
                <span className="visually-hidden">
                  {t('ui.results.other', {
                    place: r.place,
                    nick: nick(r.seat),
                    amount: amount(r.capital.total),
                  })}
                  {leftNote(r.seat)}
                </span>
                <span className="who" aria-hidden="true">
                  {r.place === 1 && <Icon name="crown" size={28} />}
                  <SeatPortrait seat={r.seat} size="lg" />
                  <span className="nick">{r.seat === you ? t('ui.hud.you') : nick(r.seat)}</span>
                  {left?.has(r.seat) === true && (
                    <span className="left" data-testid="podium-left">
                      {t('ui.hud.left')}
                    </span>
                  )}
                </span>
                <span className="step" aria-hidden="true">
                  <span className="num">{r.place}</span>
                  <Money amount={total} size="sm" />
                </span>
              </li>
            );
          })}
        </ol>
        {/* Scenario audit r5 group 2 L-9 (З424): the places past the podium right under it, not at the screen's end,
            where a phone found the fourth only after scrolling. */}
        {rows.slice(3).map((r) => (
          <p key={r.seat} className="results-chip results-podium-rest" data-testid="results-other">
            {t('ui.results.other', {
              place: r.place,
              nick: nick(r.seat),
              amount: amount(r.capital.total),
            })}
            {leftNote(r.seat)}
          </p>
        ))}
        {/* З590: outside the sheet, so «Реванш» and its row at the foot keep their place on a small phone. */}
        {share !== undefined && me !== undefined && (
          <ShareResult
            {...share}
            seat={me.seat}
            place={me.place}
            players={rows.length}
            capital={me.capital.total}
            clockMs={clockMs}
          />
        )}
      </div>
      <div className="results-body">
        {/* Retention audit M5: a loss teaches one thing; the first game's «Чому так сталося» already does. Retention
            audit r2 M3 (З263): first in the body, right under the place, so «Грати ще» never covers it. Retention audit
            r3 M3 (З267): a new level comes first, the tip right under its reward. */}
        {!levelUp && tipLine}
        {/* G3-H1: the room's rewards show even when the progress read failed (no token, 401). Retention audit H4: first in
            the body, above the capital breakdown, so a phone sees the new level and its reward without scrolling. */}
        {(rewards !== null || matchRewards !== null || xpZero !== null) && (
          <section
            className="results-xp"
            data-testid="results-xp"
            aria-labelledby="results-level"
            style={{ '--since': `${since}ms` } as CSSProperties}
          >
            <p className="results-xp-row">
              {level > 0 && (
                <strong id="results-level">{t('ui.profile.level', { n: level })}</strong>
              )}
              {/* G3-H1: the room's number is this match's own; the growth of the total is the fallback. */}
              {gained > 0 && (
                <span className="plus" role="status" data-testid="results-xp-gained">
                  {t('ui.results.xp', { n: gained })}
                </span>
              )}
            </p>
            {/* Retention audit r3 M1 (З269): 0 XP had no word, and «прив'яжи вхід» read as the reason. */}
            {xpZero === 'byBot' && gained === 0 && (
              <p className="meta" role="status" data-testid="results-xp-zero">
                {t('ui.results.xpZero.byBot')}
              </p>
            )}
            {matchRewards !== null && matchRewards.level !== null && (
              <p
                className="results-xp-row results-level-up"
                role="status"
                data-testid="results-level-up"
              >
                <Icon name="star" size={18} />
                <span className="what">{t('ui.results.levelUp', { n: matchRewards.level })}</span>
              </p>
            )}
            {matchRewards !== null && matchRewards.level !== null && (
              <LevelReward
                level={matchRewards.level}
                {...(rewards?.fromLevel === undefined ? {} : { from: rewards.fromLevel })}
                {...(wear === undefined ? {} : { wear })}
              />
            )}
            {matchRewards !== null && unlocked.length > 0 && (
              <p className="results-xp-row" data-testid="results-achievements">
                <Icon name="crown" size={18} />
                <span className="what">
                  {t('ui.results.achievements', {
                    names: unlocked.map((id) => t(`meta.ach.${id}.name` as MessageKey)).join(', '),
                  })}
                </span>
              </p>
            )}
            {matchRewards !== null && (matchRewards.level !== null || unlocked.length > 0) && (
              <p className="meta" data-testid="results-rewards-where">
                {t('ui.results.rewardsWhere')}
              </p>
            )}
            {/* Retention audit r2 M3 (З263): XP grows with the match clock up to 40 min (D243); a shorter match says so,
                instead of a smaller number alone. «Перша гра» and a newcomer's own learning-pace match get the full XP.
                Retention audit r3 M3 (З267): under the new level and its reward, so on 360×640 the line never pushes
                «Вдягнути» under the buttons. */}
            {gained > 0 && firstGame === null && botsCut === true && (
              <p className="meta" data-testid="results-xp-why">
                {t('ui.results.xpBotsDay')}
              </p>
            )}
            {gained > 0 &&
              firstGame === null &&
              (xpCut === undefined || botsCut === false) &&
              !newcomerRoom &&
              clockMs !== null &&
              clockMs < FULL_XP_CLOCK_MS && (
                <p className="meta" data-testid="results-xp-why">
                  {t('ui.results.xpShort')}
                </p>
              )}
            {/* The bar is the progress read's; hidden while it still shows the level before this match's. */}
            {rewards !== null &&
              rewards.progress.next !== null &&
              level === rewards.progress.level && (
                <>
                  <span
                    className="bar"
                    role="img"
                    aria-label={t('ui.profile.xp', {
                      xp: rewards.progress.xp,
                      next: rewards.progress.next,
                      level: rewards.progress.level + 1,
                    })}
                  >
                    <b
                      style={{
                        width: `${Math.min(100, Math.round((100 * rewards.progress.xp) / rewards.progress.next))}%`,
                      }}
                    />
                  </span>
                  {/* Clarity audit r3 M12: the bar over the weekly goal was read as the goal's; it says it is the level's. */}
                  <small className="bar-note" aria-hidden="true" data-testid="results-xp-note">
                    {t('ui.profile.xp', {
                      xp: rewards.progress.xp,
                      next: rewards.progress.next,
                      level: rewards.progress.level + 1,
                    })}
                  </small>
                </>
              )}
            {rewards !== null && rewards.goal !== null && (
              <p className="results-xp-row results-goal" data-testid="results-goal">
                {rewards.goal.done && <Icon name="check" size={18} label={t('ui.goals.done')} />}
                <span className="what">
                  {t('ui.results.goal', { goal: t(`meta.goal.${rewards.goal.id}` as MessageKey) })}
                </span>
                <b className="num">
                  {t('ui.goals.progress', {
                    progress: rewards.goal.progress,
                    target: rewards.goal.target,
                  })}
                </b>
              </p>
            )}
            {/* Retention audit r2 L2 (З423): a match that finished two goals names both. */}
            {rewards?.alsoDone !== undefined && (
              <p className="results-xp-row results-goal" data-testid="results-goal-also">
                <Icon name="check" size={18} label={t('ui.goals.done')} />
                <span className="what">
                  {t('ui.results.goal', {
                    goal: t(`meta.goal.${rewards.alsoDone.id}` as MessageKey),
                  })}
                </span>
                <b className="num">
                  {t('ui.goals.progress', {
                    progress: rewards.alsoDone.progress,
                    target: rewards.alsoDone.target,
                  })}
                </b>
              </p>
            )}
          </section>
        )}
        {levelUp && tipLine}
        {me !== undefined && (
          <section
            className="results-mine"
            data-testid="results-mine"
            aria-labelledby="results-mine-title"
          >
            <h3 id="results-mine-title" className="results-mine-title">
              <span>{t('ui.results.yourCapital')}</span>
              <Money amount={myCash + myHoldings + myLevels + myPass} size="lg" />
            </h3>
            <dl className="results-tiles">
              <div>
                <dt>{t('ui.results.cash')}</dt>
                <dd>{amount(myCash)}</dd>
              </div>
              <div>
                <dt>{t('ui.results.holdings')}</dt>
                <dd>{amount(myHoldings)}</dd>
              </div>
              <div>
                <dt>{t('ui.results.levels')}</dt>
                <dd>{amount(myLevels)}</dd>
              </div>
              {me.capital.pass > 0 && (
                <div>
                  <dt>{t('term.pass')}</dt>
                  <dd>{amount(myPass)}</dd>
                </div>
              )}
            </dl>
          </section>
        )}
        {story}
        <div className="results-chips">
          {roleGain !== null && (
            <p role="status" className="results-chip honey" data-testid="results-role">
              {t('ui.results.role', { amount: amount(roleGain) })}
            </p>
          )}
          {league !== null && (
            <p role="status" className="results-chip honey" data-testid="results-league">
              {t('ui.results.league', { points: String(league) })}
            </p>
          )}
          {league === null && leagueSkip !== null && (
            <p role="status" className="results-chip" data-testid="results-league-skip">
              {t(`ui.results.leagueSkip.${leagueSkip}`)}
            </p>
          )}
        </div>
        {firstGame !== null && bankrupt && firstGame.why !== null && (
          <section className="rl-card why" data-testid="why" aria-labelledby="why-title">
            <CardSeen card="why" />
            <h2 id="why-title">{t('ui.why.title')}</h2>
            {firstGame.why.payment !== null && (
              <p>
                {t('ui.why.payment', {
                  amount: amount(firstGame.why.payment.amount),
                  cell: firstGame.cellLabel(firstGame.why.payment.cell),
                  nick: nick(firstGame.why.payment.owner),
                })}
              </p>
            )}
            <p>
              {t('ui.why.cash', {
                cash: amount(firstGame.why.cash),
                assets: amount(firstGame.why.assets),
              })}
            </p>
            <p>
              {t(`ui.why.tip.${firstGame.why.tip}`, {
                'rules.groupRentMult': config.groupRentMultiplier,
              })}
            </p>
          </section>
        )}
        {firstGame !== null ? (
          <div className="results-actions">
            {bankrupt && (
              <Button variant="primary" data-testid="new-game" onClick={firstGame.onNewGame}>
                {t('ui.results.newGame')}
              </Button>
            )}
            <button
              type="button"
              className={bankrupt ? undefined : 'rl-cta rl-cta-md'}
              data-testid="play-friends"
              onClick={firstGame.onFriends}
            >
              {t('ui.results.friends')}
            </button>
            {/* Retention audit r1 M3 (З147): a newcomer who came alone and won has somewhere to go besides friends. */}
            {!bankrupt && (
              <Button data-testid="new-game" onClick={firstGame.onNewGame}>
                {t('ui.results.newGame')}
              </Button>
            )}
            {!bankrupt && (
              <button type="button" onClick={onLeave}>
                {t('ui.room.toHub')}
              </button>
            )}
          </div>
        ) : (
          <div className="results-actions">
            {you !== null && onRematch !== undefined && (
              <Button
                variant="primary"
                data-testid="rematch"
                aria-disabled={ready || closed}
                aria-pressed={ready}
                className={joined ? 'results-rematch-joined' : undefined}
                onClick={() => {
                  if (ready || closed) return;
                  setVoted(true);
                  onRematch();
                }}
              >
                {joined && <Icon name="check" size={20} />}
                {t(joined ? 'ui.results.rematchJoined' : 'ui.results.rematch')}
              </Button>
            )}
            {/* Clarity audit r2 menus M9: before the first vote nothing said the button goes when the room closes. */}
            {you !== null && onRematch !== undefined && rematch === null && !closed && (
              <p className="meta" data-testid="rematch-how">
                {openSec === null || openSec === 0
                  ? t('ui.results.rematchHow')
                  : t('ui.results.rematchOpen', { time: clockText(openSec * 1000) })}
              </p>
            )}
            {rematch !== null && sec !== null && !closed && (
              <p role="status" data-testid="rematch-count">
                {t('ui.results.rematchCount', {
                  ready: rematch.ready.length,
                  of: rematch.of,
                  sec: String(sec).padStart(2, '0'),
                })}
                {waitingFor.length > 0 && (
                  <span className="results-rematch-waiting" data-testid="rematch-waiting">
                    {t('ui.results.rematchWaiting', {
                      names: waitingFor.map((s) => nick(s)).join(', '),
                    })}
                  </span>
                )}
              </p>
            )}
            {/* З466: the table hears of a friend who joins the rematch, not only the one who called them. */}
            {rematchGuests.length > 0 && !closed && (
              <p role="status" data-testid="rematch-guests">
                {t('ui.results.rematchGuests', {
                  names: rematchGuests.map((n) => n ?? t('ui.rematchTogether.friend')).join(', '),
                })}
              </p>
            )}
            {rematchFailed !== null && (!ready || closed) && rematch === null && (
              <p role="status" data-testid="rematch-failed">
                {t('ui.results.rematchFailed')}
              </p>
            )}
            {missed && (
              <p role="status" data-testid="rematch-missed">
                {t('ui.results.rematchMissed')}
              </p>
            )}
            {missed && (
              // Scenario audit r2 group 2 M-4: the seat is a bot there, and the friends can call this player in.
              <p role="status" data-testid="rematch-call-in">
                {t('ui.results.rematchCallIn')}
              </p>
            )}
            {onRematchTogether !== undefined && !closed && (
              <button
                type="button"
                className="results-rematch-together"
                data-testid="rematch-together"
                onClick={onRematchTogether}
              >
                {t('ui.rematchTogether.add')}
              </button>
            )}
            {onRematch === undefined && onPlayAgain !== undefined && (
              <Button variant="primary" data-testid="play-again" onClick={onPlayAgain}>
                {t('ui.results.newGame')}
              </Button>
            )}
            <button type="button" onClick={onLeave}>
              {t('ui.room.toHub')}
            </button>
          </div>
        )}
        {cards.length > 0 && (
          <ul className="results-people" data-testid="results-people">
            {cards.map(({ seat, card }) => (
              <li key={seat}>{card}</li>
            ))}
          </ul>
        )}
        {aside}
        {/* Issue 105: six columns are wider than a phone; the table scrolls in its own box, not the page (WCAG 1.4.10). */}
        <div
          className="results-table"
          tabIndex={0}
          role="group"
          aria-labelledby="results-table-title"
        >
          <table>
            <caption id="results-table-title">{t('ui.results.capital')}</caption>
            <thead>
              <tr>
                {/* З477: the player column's header is named for the screen reader (axe: empty table header). */}
                <th scope="col">
                  <span className="visually-hidden">{t('ui.plan.players')}</span>
                </th>
                <th scope="col">{t('ui.results.capital')}</th>
                <th scope="col">{t('ui.results.cash')}</th>
                <th scope="col">{t('ui.results.holdings')}</th>
                <th scope="col">{t('ui.results.levels')}</th>
                <th scope="col">{t('term.pass')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const [cash = 0, holdings = 0, levels = 0, pass = 0] = shown[i] ?? [];
                return (
                  <tr
                    key={r.seat}
                    data-testid="result-row"
                    data-place={r.place}
                    aria-current={r.seat === you ? 'true' : undefined}
                  >
                    <th scope="row">
                      {nick(r.seat)} ·{' '}
                      {r.gap === 0
                        ? t('ui.results.leader', { place: String(r.place) })
                        : t('ui.results.place', { place: String(r.place), amount: amount(r.gap) })}
                      {leftNote(r.seat)}
                      <WornTitle id={appearance?.get(r.seat)?.title} />
                    </th>
                    <td>{amount(cash + holdings + levels + pass)}</td>
                    <td>{amount(cash)}</td>
                    <td>{amount(holdings)}</td>
                    <td>{amount(levels)}</td>
                    <td>{amount(pass)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {/* Spec §25 З990: this layer covers the match menu, so the row is here too, the last thing on the sheet. */}
        <div className="rl-set-card">
          <ReportProblem />
        </div>
      </div>
    </section>
  );
}
